import { GoogleGenAI } from "@google/genai";
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

// history: [{ role: "user" | "model", parts: [{ text }] }]
export async function* streamAnswer(history) {
  const stream = await ai.models.generateContentStream({
    model: process.env.GEMINI_MODEL || "gemini-2.5-flash",
    contents: history,
  });
  for await (const chunk of stream) if (chunk.text) yield chunk.text;
}
