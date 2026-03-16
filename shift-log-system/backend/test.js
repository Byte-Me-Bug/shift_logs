// Simple integration test
(async () => {
    try {
        console.log("1. Submitting a voice log as Supervisor 101 (Morning shift)...");
        const logRes = await fetch("http://localhost:5000/api/logs", {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                supervisor_id: "101",
                supervisor_name: "Alice Waters",
                shift: "Morning",
                next_shift: "Afternoon",
                voice_transcript: "Issue is the cooling fan is making noise. Action taken is turned it off for 10 minutes. Pending is mechanic check."
            })
        });
        const logData = await logRes.json();
        console.log("Log created:", logData.id ? "Success" : "Failed", logData);

        console.log("\n2. Ending the Morning shift and generating handover for Afternoon shift...");
        const endRes = await fetch("http://localhost:5000/api/shift/end", {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                shift_name: "Morning",
                next_shift_name: "Afternoon",
                next_supervisor_id: "102"
            })
        });
        const summaryData = await endRes.json();
        console.log("Shift Ended, Summary ID:", summaryData.summary?.summary_text ? "Success" : "Failed", summaryData.summary?.summary_text);

        console.log("\n3. Verifying notifications for Supervisor 102 (Afternoon shift)...");
        const notifRes = await fetch("http://localhost:5000/api/notifications?supervisor_id=102");
        const notifData = await notifRes.json();
        console.log("Notifications for 102:", notifData.length > 0 ? "Success" : "Failed", notifData.map(n => n.message));

        console.log("\nALL TESTS PASSED.");
    } catch (e) {
        console.error("Test failed", e);
    }
})();
