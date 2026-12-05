import { GoogleGenAI } from "@google/genai";
const apiKey = (process.env.GEMINI_API_KEY || "").trim();
// Google AI Studio keys (they can start with "AIza" or "AQ.") use the Gemini API.
// Set GEMINI_USE_VERTEXAI=true only for a Google Cloud Vertex AI key.
const vertexai = process.env.GEMINI_USE_VERTEXAI === "true";
const ai = new GoogleGenAI({ apiKey, vertexai });

// Main model first, then a lighter fallback used when the main one is busy.
const models = [...new Set([
  (process.env.GEMINI_MODEL || "gemini-flash-latest").trim(),
  (process.env.GEMINI_FALLBACK_MODEL || "gemini-flash-lite-latest").trim(),
])];
const lite = models.at(-1);
const embedModel = (process.env.GEMINI_EMBED_MODEL || "gemini-embedding-001").trim();
const busy = (e) => [429, 500, 503].includes(e?.status);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const BASE = "You are QnA, a helpful assistant. Answer accurately and clearly using Markdown. " +
  "Put code in fenced blocks with a language name. Write math in LaTeX: $...$ inline and $$...$$ on its own line. " +
  "If you are not sure about something, say so.";

export const PERSONAS = {
  default: { label: "Helpful", prompt: "" },
  teacher: { label: "Teacher", prompt: "Act as a patient teacher. Explain step by step with simple examples, define new terms, and end with a short recap." },
  coder: { label: "Coder", prompt: "Act as a senior software engineer. Prefer working code with brief explanations, mention edge cases, and follow best practices." },
  concise: { label: "Short answers", prompt: "Be brief. Answer in at most a few sentences or a short list unless the user asks for detail." },
  hinglish: { label: "Hinglish", prompt: "Reply in friendly, simple Hinglish (Hindi written in English letters mixed with English), like a helpful friend." },
};

export const systemPrompt = (persona, instructions) =>
  [BASE, PERSONAS[persona]?.prompt, instructions && `The user's own instructions (follow them unless unsafe):\n${instructions}`]
    .filter(Boolean).join("\n\n");

// Starts the stream, retrying busy/overloaded errors and then trying the fallback model.
async function openStream(contents, config) {
  let last;
  for (const model of models) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        return await ai.models.generateContentStream({ model, contents, config });
      } catch (e) {
        last = e;
        console.error(`Gemini error (${model}, try ${attempt + 1}):`, e?.status, e?.message);
        if (!busy(e)) break; // a wrong model name moves on to the fallback; retrying won't help
        if (attempt === 0) await wait(1000);
      }
    }
  }
  throw last;
}

// contents: [{ role: "user" | "model", parts: [...] }]. Yields { text } pieces, then { sources } for web search.
export async function* streamAnswer(contents, { system, webSearch } = {}) {
  const config = {};
  if (system) config.systemInstruction = system;
  if (webSearch) config.tools = [{ googleSearch: {} }];
  let stream;
  try { stream = await openStream(contents, config); }
  catch (e) {
    // Web search has its own (small) free quota. If it fails, still answer, just without searching.
    if (!webSearch) throw e;
    delete config.tools;
    stream = await openStream(contents, config);
    yield { notice: "Web search is not available right now (Google quota limit), so this answer is from Gemini's own knowledge." };
  }
  const sources = new Map();
  for await (const chunk of stream) {
    const text = chunk.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("");
    if (text) yield { text };
    for (const g of chunk.candidates?.[0]?.groundingMetadata?.groundingChunks || [])
      if (g.web?.uri) sources.set(g.web.uri, g.web.title || new URL(g.web.uri).hostname);
  }
  if (sources.size) yield { sources: [...sources].map(([uri, title]) => ({ uri, title, kind: "web" })) };
}

// A short chat title and three follow-up questions, made by the light model.
export async function suggest(question, answer) {
  const res = await ai.models.generateContent({
    model: lite,
    contents: [{ role: "user", parts: [{ text:
      `Question: ${question.slice(0, 1500)}\n\nAnswer: ${answer.slice(0, 3000)}\n\n` +
      "Give (1) a title for this chat of at most 6 words, no quotes, and (2) three short follow-up questions the user " +
      "might ask next, written as the user, in the same language as the question." }] }],
    config: {
      responseMimeType: "application/json",
      responseSchema: { type: "OBJECT", required: ["title", "followups"], properties: {
        title: { type: "STRING" }, followups: { type: "ARRAY", items: { type: "STRING" } } } },
    },
  });
  const d = JSON.parse(res.text);
  return { title: String(d.title || "").slice(0, 80), followups: (d.followups || []).slice(0, 3).map((q) => String(q).slice(0, 200)) };
}

// Embeddings for document search. task is RETRIEVAL_DOCUMENT for stored chunks, RETRIEVAL_QUERY for questions.
export async function embed(texts, task = "RETRIEVAL_DOCUMENT") {
  const out = [];
  for (let i = 0; i < texts.length; i += 100) {
    const r = await ai.models.embedContent({
      model: embedModel, contents: texts.slice(i, i + 100), config: { taskType: task, outputDimensionality: 768 },
    });
    out.push(...r.embeddings.map((e) => e.values));
  }
  return out;
}
