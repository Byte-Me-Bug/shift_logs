import express from 'express';
import { collection, addDoc, getDocs, query, where, Timestamp, doc, deleteDoc, updateDoc, getDoc } from "firebase/firestore";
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

        // Query for logs belonging to this shift
        // We fetch ALL logs for these filters and filter by 'resolved' in JS to avoid complex indexes
        const qCreated = query(collection(db, "shift_logs"), where("shift", "==", shift_id || shift_name));
        const qHanded = query(collection(db, "shift_logs"), where("handed_over_to", "==", shift_id || shift_name));

        const [snapCreated, snapHanded] = await Promise.all([getDocs(qCreated), getDocs(qHanded)]);
        
        console.log(`Checking logs for shift ID: ${shift_id || shift_name}`);
        console.log(`Native logs found: ${snapCreated.size}`);
        console.log(`Handed-over logs found: ${snapHanded.size}`);

        const combinedDocs = [];
        const seenIds = new Set();

        const processDoc = (d) => {
            const data = d.data();
            const logId = d.id;
            const status = data.status || 'pending';
            
            if (seenIds.has(logId)) return;

            console.log(`Checking Log [${logId}] - Current Status: ${status}`);

            if (status === 'resolved') {
                console.log(`>> Log [${logId}] is RESOLVED. Stopping handover journey.`);
                return;
            }

            // If not resolved, add to the handover pool
            combinedDocs.push(d);
            seenIds.add(logId);
            console.log(`>> Log [${logId}] is ${status}. Added to handover pool for ${next_shift_name}.`);
        };

        snapCreated.docs.forEach(processDoc);
        snapHanded.docs.forEach(processDoc);

        const logCount = combinedDocs.length;
        console.log(`FINAL HANDOVER COUNT: ${logCount}`);
        
        // Initialize summary variables
        let pending_issues = 0;
        let combinedIssues = [];
        let summary_text = "Shift completed normally.";
        
        // 1. Create a PRIMARY SHIFT SUMMARY Notification at the top
        await addDoc(collection(db, "notifications"), {
            receiver_supervisor_id: next_supervisor_id,
            receiver_shift: next_shift_name,
            message: `Shift Handover: ${shift_name} ended with ${logCount} pending logs.`,
            summary_shift: shift_name,
            status: 'unread',
            is_summary: true,
            sent_time: new Date()
        });

        // 2. Create INDIVIDUAL Notifications for each log
        for (const logDoc of combinedDocs) {
            const data = logDoc.data();
            
            // Build the pending summary list (everything handed over now is pending)
            pending_issues++;
            combinedIssues.push(`- ${data.pending && data.pending !== 'None' ? data.pending : data.issue}`);

            const detailedLogEntry = {
                log_id: logDoc.id,
                issue: data.issue || 'None',
                action: data.action || 'None',
                pending: data.pending || 'None',
                status: data.status || 'pending'
            };

            await addDoc(collection(db, "notifications"), {
                receiver_supervisor_id: next_supervisor_id,
                receiver_shift: next_shift_name,
                message: `Log: ${data.issue}`,
                summary_shift: shift_name,
                detailed_logs: [detailedLogEntry],
                log_id: logDoc.id,
                status: 'unread',
                is_log: true,
                sent_time: new Date()
            });

            // Mark log as handed over to the NEXT shift
            await updateDoc(doc(db, "shift_logs", logDoc.id), {
                handed_over_to: next_shift_name
            });
        }

        if (pending_issues > 0) {
            summary_text = `Handover Notice: ${pending_issues} pending tasks for next shift:\n` + combinedIssues.join('\n');
        } else if (logCount > 0) {
            summary_text = `Shift completed with ${logCount} logs. No pending tasks.`;
        } else {
            summary_text = `No issues reported during this shift.`;
        }

        // Generate Summary Document (General record)
        const summaryData = {
            shift: shift_name,
            date: date || new Date().toISOString().split('T')[0],
            total_logs: logCount,
            pending_issues,
            summary_text,
            next_shift: next_shift_name,
            generated_at: new Date()
        };
        await addDoc(collection(db, "shift_summaries"), summaryData);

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
        const getTime = (ca) => {
            if (!ca) return 0;
            if (ca.seconds) return ca.seconds * 1000;
            return new Date(ca).getTime();
        };
        logs.sort((a, b) => getTime(b.created_at) - getTime(a.created_at));
        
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

router.put('/logs/:id/resolve', async (req, res) => {
    try {
        const { id } = req.params;
        console.log(`Backend resolving log: ${id}`);
        
        // 1. Update the log document (if it exists)
        const logRef = doc(db, "shift_logs", id);
        const logSnap = await getDoc(logRef);
        
        if (logSnap.exists()) {
            await updateDoc(logRef, { status: 'resolved' });
            console.log(`Log [${id}] status set to resolved in shift_logs.`);
        } else {
            console.warn(`Log [${id}] not found in shift_logs. Skipping document update, but will still update notifications.`);
        }

        // 2. Find and update all notifications referencing this log
        const q = query(collection(db, "notifications"), where("log_id", "==", id));
        const snapshot = await getDocs(q);
        console.log(`Found ${snapshot.size} notifications to update for log ${id}.`);

        for (const nDoc of snapshot.docs) {
            const data = nDoc.data();
            if (data.detailed_logs && Array.isArray(data.detailed_logs)) {
                const updatedLogs = data.detailed_logs.map(log => 
                    (log.log_id === id) ? { ...log, status: 'resolved' } : log
                );
                await updateDoc(doc(db, "notifications", nDoc.id), { detailed_logs: updatedLogs });
                console.log(`Updated notification [${nDoc.id}] detailed_logs.`);
            } else {
                console.warn(`Notification [${nDoc.id}] has no detailed_logs or is not an array.`);
            }
        }

        res.status(200).json({ message: "Log marked as resolved and notifications updated" });
    } catch (error) {
        console.error("Error in /api/logs/:id/resolve:", error);
        res.status(500).json({ error: "Failed to resolve log", detail: error.message });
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

router.delete('/notifications/:id', async (req, res) => {
    try {
        const { id } = req.params;
        await deleteDoc(doc(db, "notifications", id));
        res.status(200).json({ message: "Notification deleted successfully" });
    } catch (error) {
        console.error("Error deleting notification:", error);
        res.status(500).json({ error: "Failed to delete notification" });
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
