import { Router } from "express";
import mongoose from "mongoose";
import auth from "../middleware/auth.js";
import { Doc, Chunk } from "../models/Document.js";
import { extractText, chunkText, TEXT_TYPES } from "../services/docs.js";
import { embed } from "../services/gemini.js";

const r = Router();
r.use(auth);
const MAX_DOCS = 20, MAX_CHUNKS = 300;

r.get("/", async (req, res) =>
  res.json(await Doc.find({ user: req.userId }).select("name size chunks createdAt").sort({ createdAt: -1 })));

// Upload a PDF or text file: read it, split it, embed every piece, and store it for searching.
r.post("/", async (req, res) => {
  const { name, mimeType, data } = req.body;
  if (![...TEXT_TYPES, "application/pdf"].includes(mimeType)) return res.status(400).json({ error: "Upload a PDF, TXT, MD or CSV file" });
  const buf = Buffer.from(String(data || ""), "base64");
  if (!buf.length || buf.length > 3 * 1024 * 1024) return res.status(400).json({ error: "Files must be 3 MB or smaller" });
  if (await Doc.countDocuments({ user: req.userId }) >= MAX_DOCS)
    return res.status(400).json({ error: `You can keep up to ${MAX_DOCS} documents. Delete one first.` });

  let text;
  try { text = await extractText(buf, mimeType); } catch { return res.status(400).json({ error: "Could not read this file" }); }
  const pieces = chunkText(text).slice(0, MAX_CHUNKS);
  if (!pieces.length) return res.status(400).json({ error: "No text found in this file (scanned PDFs are not supported)" });

  let vectors;
  try { vectors = await embed(pieces); } catch (e) {
    console.error("Embed error:", e?.status, e?.message);
    return res.status(503).json({ error: "Could not process the document right now. Try again in a minute." });
  }
  const doc = await Doc.create({ user: req.userId, name: String(name || "document").slice(0, 120), size: buf.length, chunks: pieces.length });
  await Chunk.insertMany(pieces.map((t, i) => ({ user: req.userId, doc: doc._id, text: t, embedding: vectors[i] })));
  res.status(201).json(doc);
});

r.delete("/:id", async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: "Document not found" });
  const d = await Doc.findOneAndDelete({ _id: req.params.id, user: req.userId });
  if (d) await Chunk.deleteMany({ doc: d._id });
  res.json({ ok: true });
});
export default r;
