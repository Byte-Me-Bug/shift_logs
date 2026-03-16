import OpenAI from "openai";
import dotenv from "dotenv";

dotenv.config();

const openai = new OpenAI({
    baseURL: "http://localhost:1234/v1",
    apiKey: "lm-studio",
});

async function testExtractFields(transcript) {
    if (!transcript) return { issue: "", action: "", pending: "", priority: "Normal" };
    
    console.log("Calling Local LM Studio...");
    try {
        const completion = await openai.chat.completions.create({
            model: "local-model",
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

        const rawJson = completion.choices[0].message.content;
        return JSON.parse(rawJson);
    } catch (e) {
        console.error("LLM Extraction failed", e);
        return { error: e.message };
    }
}

(async () => {
    const example = "Generator 2 is overheating. I informed the maintenance team. We are waiting for the replacement motor.";
    console.log("Input:", example);
    const result = await testExtractFields(example);
    console.log("Extracted:", result);
})();
