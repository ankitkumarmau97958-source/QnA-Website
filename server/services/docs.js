import { Doc, Chunk } from "../models/Document.js";
import { embed } from "./gemini.js";

export const TEXT_TYPES = ["text/plain", "text/markdown", "text/csv"];

// Turns an uploaded file into plain text.
export async function extractText(buf, mimeType) {
  if (mimeType === "application/pdf") {
    const { getDocumentProxy, extractText: pdfText } = await import("unpdf");
    const { text } = await pdfText(await getDocumentProxy(new Uint8Array(buf)), { mergePages: true });
    return text;
  }
  return buf.toString("utf8");
}

// Splits text into ~1000-character pieces that overlap a little, breaking at paragraph or sentence ends.
export function chunkText(text, size = 1000, overlap = 150) {
  const clean = text.replace(/\r/g, "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  const out = [];
  for (let i = 0; i < clean.length;) {
    let end = Math.min(i + size, clean.length);
    if (end < clean.length) {
      const cut = Math.max(clean.lastIndexOf("\n\n", end), clean.lastIndexOf(". ", end));
      if (cut > i + size / 2) end = cut + 1;
    }
    const piece = clean.slice(i, end).trim();
    if (piece) out.push(piece);
    if (end >= clean.length) break;
    i = Math.max(end - overlap, i + 1);
  }
  return out;
}

const cosine = (a, b) => {
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  return dot / (Math.sqrt(na * nb) || 1);
};

// Finds the parts of the user's documents most related to the question.
export async function searchDocs(userId, question, k = 5) {
  const chunks = await Chunk.find({ user: userId }).select("doc text embedding").limit(3000).lean();
  if (!chunks.length) return [];
  const [q] = await embed([question], "RETRIEVAL_QUERY");
  const top = chunks.map((c) => ({ ...c, score: cosine(q, c.embedding) }))
    .sort((a, b) => b.score - a.score).slice(0, k).filter((c) => c.score > 0.45);
  const names = new Map((await Doc.find({ _id: { $in: top.map((c) => c.doc) } }).select("name").lean())
    .map((d) => [String(d._id), d.name]));
  return top.map((c) => ({ text: c.text, name: names.get(String(c.doc)) || "Document" }));
}
