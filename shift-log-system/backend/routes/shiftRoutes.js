import express from 'express';
import { collection, addDoc, getDocs, query, where, Timestamp, doc, deleteDoc, updateDoc } from "firebase/firestore";
import { db } from '../firebase.js';
import OpenAI from "openai";

const router = express.Router();

// Initialize OpenAI client pointing to Local LM Studio
const openai = new OpenAI({
    baseURL: "http://localhost:1234/v1",
    apiKey: "lm-studio", // LM Studio doesn't strictly require an API key, but a placeholder is good practice
});

// Use Local LLM to extract structured data from natural speech
async function extractFieldsWithLLM(transcript) {
    if (!transcript) return { issue: "", action: "", pending: "", priority: "Normal" };
    
    try {
        const completion = await openai.chat.completions.create({
            model: "local-model", // LM Studio ignores this if only one model is loaded
            messages: [
                {
                    role: "system",
                    content: `You are an AI assistant for a factory shift handover system.
The user will provide a raw voice transcript. 
Extract the information into strict JSON with exactly these keys: "issue", "action", "pending", "priority".
- "issue": The main problem described.
- "action": What the supervisor did about it.
- "pending": What still needs to be done.
- "priority": "High" if urgent/critical, otherwise "Normal".
Reply ONLY with valid JSON. No markdown formatting or extra text.`
                },
                {
                    role: "user",
                    content: transcript
                }
            ]
        });

        // Strip markdown backticks in case the Local LLM includes them
        const rawJson = completion.choices[0].message.content.replace(/```json|```/g, '').trim();
        return JSON.parse(rawJson);
    } catch (e) {
        console.error("LLM Extraction failed, falling back to basic extraction", e);
        return {
            issue: "General observation",
            action: transcript.substring(0, 100),
            pending: "None",
            priority: "Normal"
        };
    }
}

// 1. Submit a Shift Log
router.post('/logs', async (req, res) => {
    try {
        const { supervisor_id, supervisor_name, shift, next_shift, voice_transcript } = req.body;

        // Use LLM to extract structured fields from natural transcript
        const extracted = await extractFieldsWithLLM(voice_transcript);

        const logData = {
            supervisor_id,
            supervisor_name,
            shift,
            next_shift,
            ...extracted,
            status: 'pending',
            voice_transcript,
            created_at: new Date()
        };

        const docRef = await addDoc(collection(db, "shift_logs"), logData);
        res.status(201).json({ id: docRef.id, ...logData });
    } catch (error) {
        console.error("Error adding log:", error);
        res.status(500).json({ error: "Failed to submit shift log" });
    }
});

// 2. End Shift & Generate Summary
router.post('/shift/end', async (req, res) => {
    try {
        const { shift_id, shift_name, date, next_shift_name, next_supervisor_id } = req.body;

        // Query all logs for this shift on this date
        const logsQuery = query(collection(db, "shift_logs"), where("shift", "==", shift_id || shift_name));
        // Since we are mocking the date for prototype, we just query by shift.
        // In a real app we would use timestamps boundaries.
        let total_logs = 0;
        let pending_issues = 0;
        let summary_text = "Shift completed normally.";
        let combinedIssues = [];
        let detailedLogs = [];

        // We use a batch update to link logs to the next shift
        const logsSnapshot = await getDocs(logsQuery);
        
        for (const logDoc of logsSnapshot.docs) {
            const data = logDoc.data();
            total_logs++;
            if (data.pending && data.pending !== "None") {
                pending_issues++;
                combinedIssues.push(`- ${data.pending}`);
            }
            detailedLogs.push({
                issue: data.issue || 'None',
                action: data.action || 'None',
                pending: data.pending || 'None'
            });

            // Mark the log as handed over to the next shift
            await updateDoc(doc(db, "shift_logs", logDoc.id), {
                handed_over_to: next_shift_name
            });
        }

        if (pending_issues > 0) {
            summary_text = `There are ${pending_issues} pending tasks for the next shift:\n` + combinedIssues.join('\n');
        } else if (total_logs > 0) {
            summary_text = `Shift completed with ${total_logs} logs. No pending tasks.`;
        } else {
            summary_text = `No issues reported during this shift.`;
        }

        // Generate Summary Document
        const summaryData = {
            shift: shift_name,
            date: date || new Date().toISOString().split('T')[0],
            total_logs,
            pending_issues,
            summary_text,
            next_shift: next_shift_name,
            generated_at: new Date()
        };
        const summaryRef = await addDoc(collection(db, "shift_summaries"), summaryData);

        // Generate Notification for next shift supervisor
        const notificationData = {
            receiver_supervisor_id: next_supervisor_id,
            receiver_shift: next_shift_name,
            message: `Handover from ${shift_name} shift completed. Please review the shift summary.`,
            summary_shift: shift_name,
            summary_id: summaryRef.id,
            detailed_logs: detailedLogs,
            status: 'unread',
            sent_time: new Date()
        };
        await addDoc(collection(db, "notifications"), notificationData);

        res.status(200).json({ summary: summaryData, message: "Shift summary and notification generated." });
    } catch (error) {
        console.error("Error ending shift:", error);
        res.status(500).json({ error: "Failed to end shift" });
    }
});

// 3. Get generic data endpoints for frontend (Logs, Notifications)
router.get('/logs', async (req, res) => {
    try {
        const { shift } = req.query;
        if (!shift) {
            const snapshot = await getDocs(collection(db, "shift_logs"));
            return res.json(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
        }

        // Fetch logs created for this shift
        const q1 = query(collection(db, "shift_logs"), where("shift", "==", shift));
        // Fetch logs handed over to this shift from previous
        const q2 = query(collection(db, "shift_logs"), where("handed_over_to", "==", shift));

        const [s1, s2] = await Promise.all([getDocs(q1), getDocs(q2)]);
        
        const logs = [];
        const seenIds = new Set();

        [...s1.docs, ...s2.docs].forEach(doc => {
            if (!seenIds.has(doc.id)) {
                logs.push({ id: doc.id, ...doc.data() });
                seenIds.add(doc.id);
            }
        });

        // Sort by creation time (most recent first)
        logs.sort((a, b) => (b.created_at?.seconds || 0) - (a.created_at?.seconds || 0));
        
        res.json(logs);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

router.delete('/logs/:id', async (req, res) => {
    try {
        const { id } = req.params;
        await deleteDoc(doc(db, "shift_logs", id));
        res.status(200).json({ message: "Log deleted successfully" });
    } catch (error) {
        console.error("Error deleting log:", error);
        res.status(500).json({ error: "Failed to delete log" });
    }
});

router.put('/notifications/:id/read', async (req, res) => {
    try {
        const { id } = req.params;
        await updateDoc(doc(db, "notifications", id), { status: 'read' });
        res.status(200).json({ message: "Notification marked as read" });
    } catch (error) {
        console.error("Error updating notification:", error);
        res.status(500).json({ error: "Failed to update notification" });
    }
});

router.get('/notifications', async (req, res) => {
    try {
        const { supervisor_id } = req.query;
        let q = collection(db, "notifications");
        if (supervisor_id) q = query(q, where("receiver_supervisor_id", "==", supervisor_id));
        const snapshot = await getDocs(q);
        const notifs = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        res.json(notifs);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

router.get('/summaries', async (req, res) => {
    try {
        const snapshot = await getDocs(collection(db, "shift_summaries"));
        const summaries = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        res.json(summaries);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

export default router;
