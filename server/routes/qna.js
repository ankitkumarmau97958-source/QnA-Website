import { Router } from "express";
import rateLimit from "express-rate-limit";
import { randomUUID } from "crypto";
import mongoose from "mongoose";
import auth, { isAdmin, dailyLimit, today } from "../middleware/auth.js";
import Conv from "../models/Conversation.js";
import User from "../models/User.js";
import Attachment from "../models/Attachment.js";
import { streamAnswer, suggest, systemPrompt, PERSONAS } from "../services/gemini.js";
import { searchDocs, TEXT_TYPES } from "../services/docs.js";

const r = Router();
const mine = (req) => ({ _id: req.params.id, user: req.userId });
const validId = (id) => mongoose.isValidObjectId(id);
export const FILE_TYPES = ["image/png", "image/jpeg", "image/webp", "application/pdf", ...TEXT_TYPES];
export const MAX_FILE = 3 * 1024 * 1024; // keeps uploads under Vercel's 4.5 MB request limit

// Public: read-only shared chat
r.get("/shared/:shareId", async (req, res) => {
  const c = await Conv.findOne({ shareId: req.params.shareId })
    .select("title messages.role messages.content messages.sources messages.attachments.name");
  c ? res.json(c) : res.status(404).json({ error: "This shared chat does not exist or was removed" });
});

r.get("/personas", (req, res) => res.json(Object.entries(PERSONAS).map(([id, p]) => ({ id, label: p.label }))));

r.use(auth);

// Turns a stored attachment into the part Gemini reads.
const toPart = (f) => TEXT_TYPES.includes(f.mimeType)
  ? { text: `[Attached file: ${f.name}]\n${f.data.toString("utf8").slice(0, 100000)}` }
  : { inlineData: { mimeType: f.mimeType, data: f.data.toString("base64") } };

// Ask / regenerate / edit: streams the answer as Server-Sent Events
r.post("/ask", rateLimit({ windowMs: 60000, limit: 20, keyGenerator: (req) => req.userId,
  message: { error: "Too many questions. Wait a minute and try again." } }), async (req, res) => {
  const { question, conversationId, regenerate, editMessageId, persona, webSearch, useDocs } = req.body;
  const fileIds = (Array.isArray(req.body.attachments) ? req.body.attachments : []).filter(validId).slice(0, 5);

  // Daily limit (admins have none)
  const u = await User.findById(req.userId);
  if (!u) return res.status(401).json({ error: "Please log in to continue" });
  if (u.usage?.day !== today()) u.usage = { day: today(), count: 0 };
  if (!isAdmin(u) && u.usage.count >= dailyLimit())
    return res.status(429).json({ error: `You have used all ${dailyLimit()} questions for today. Come back tomorrow!` });

  let c = null;
  if (conversationId) {
    if (!validId(conversationId)) return res.status(404).json({ error: "Conversation not found" });
    c = await Conv.findOne({ _id: conversationId, user: req.userId });
    if (!c) return res.status(404).json({ error: "Conversation not found" });
  }
  if (persona && PERSONAS[persona] && c) c.persona = persona;

  if (regenerate) {
    if (c?.messages.at(-1)?.role !== "model") return res.status(400).json({ error: "Nothing to regenerate" });
    c.messages.pop();
  } else {
    const q = (question || "").trim();
    if (q.length > 4000 || (!q && !fileIds.length)) return res.status(400).json({ error: "Question must be 1 to 4000 characters" });
    let attachments = [];
    if (editMessageId) {
      // Edit an earlier question: drop it and everything after it, then ask again.
      const i = c ? c.messages.findIndex((m) => String(m._id) === String(editMessageId) && m.role === "user") : -1;
      if (i < 0) return res.status(404).json({ error: "Message not found" });
      attachments = c.messages[i].attachments;
      c.messages = c.messages.slice(0, i);
    } else if (fileIds.length) {
      const files = await Attachment.find({ _id: { $in: fileIds }, user: req.userId }).select("name mimeType");
      attachments = files.map((f) => ({ file: f._id, name: f.name, mimeType: f.mimeType }));
    }
    c ||= new Conv({ user: req.userId, title: (q || attachments[0]?.name || "New chat").slice(0, 60),
      persona: PERSONAS[persona] ? persona : "default" });
    c.messages.push({ role: "user", content: q, attachments });
    if (attachments.length) await Attachment.updateMany({ _id: { $in: attachments.map((a) => a.file) } }, { conversation: c._id });
  }

  u.usage.count++;
  await u.save();

  res.set({ "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive" });
  res.flushHeaders();
  const send = (o) => res.write(`data: ${JSON.stringify(o)}\n\n`);
  const userMsg = c.messages.at(-1);
  send({ conversationId: c._id, userMessageId: userMsg._id, usage: { count: u.usage.count, limit: isAdmin(u) ? null : dailyLimit() } });

  let full = "", closed = false, sources = [];
  res.on("close", () => { closed = true; });
  try {
    // The last 10 messages, with their files, are the context Gemini sees.
    const recent = c.messages.slice(-10);
    const ids = recent.flatMap((m) => m.attachments.map((a) => a.file));
    const files = ids.length ? await Attachment.find({ _id: { $in: ids }, user: req.userId }) : [];
    const byId = new Map(files.map((f) => [String(f._id), f]));
    const contents = recent.map((m) => ({ role: m.role, parts: [
      ...m.attachments.map((a) => byId.get(String(a.file))).filter(Boolean).map(toPart),
      ...(m.content ? [{ text: m.content }] : []),
    ] })).filter((m) => m.parts.length);

    if (useDocs && userMsg.content) {
      const hits = await searchDocs(req.userId, userMsg.content).catch((e) => { console.error("Doc search:", e.message); return []; });
      if (hits.length) {
        contents.at(-1).parts.unshift({ text: "Excerpts from the user's own documents. Use them if relevant and name the document you used:\n\n" +
          hits.map((h, i) => `[${i + 1}] From "${h.name}":\n${h.text}`).join("\n\n") });
        sources = [...new Set(hits.map((h) => h.name))].map((title) => ({ title, uri: "", kind: "doc" }));
      }
    }

    for await (const piece of streamAnswer(contents, { system: systemPrompt(c.persona, u.instructions), webSearch: Boolean(webSearch) })) {
      if (closed) break;
      if (piece.text) { full += piece.text; send({ t: piece.text }); }
      if (piece.sources) sources = [...sources, ...piece.sources];
      if (piece.notice) send({ notice: piece.notice });
    }
  } catch (e) {
    console.error("Gemini error:", e?.status, e?.message);
    send({ error: [429, 503].includes(e?.status)
      ? "Gemini is busy right now. Please try again in a minute."
      : "Gemini could not answer right now. Try again in a moment." });
  }
  if (full) c.messages.push({ role: "model", content: full, sources });
  // A failed answer does not count toward the daily limit.
  else await User.updateOne({ _id: u._id, "usage.day": u.usage.day, "usage.count": { $gt: 0 } }, { $inc: { "usage.count": -1 } });
  await c.save();
  const answer = full && c.messages.at(-1);
  send({ done: true, messageId: answer ? answer._id : null, sources });

  // Follow-up questions (and a better title for a new chat), made after the answer is shown.
  if (answer && !closed) {
    try {
      const meta = await suggest(userMsg.content || "(the attached file)", full);
      answer.followups = meta.followups;
      if (c.messages.length <= 2 && !c.titleEdited && meta.title) c.title = meta.title;
      await c.save();
      send({ followups: meta.followups, title: c.title });
    } catch (e) { console.error("Suggest error:", e?.message); }
  }
  res.end();
});

// Uploads a file to attach to the next question.
r.post("/attachments", async (req, res) => {
  const { name, mimeType, data } = req.body;
  if (!FILE_TYPES.includes(mimeType)) return res.status(400).json({ error: "Attach an image (PNG, JPG, WEBP), a PDF, or a text file" });
  const buf = Buffer.from(String(data || ""), "base64");
  if (!buf.length || buf.length > MAX_FILE) return res.status(400).json({ error: "Files must be 3 MB or smaller" });
  // Clean up files that were uploaded but never sent
  await Attachment.deleteMany({ user: req.userId, conversation: null, createdAt: { $lt: new Date(Date.now() - 864e5) } });
  const f = await Attachment.create({ user: req.userId, name: String(name || "file").slice(0, 120), mimeType, size: buf.length, data: buf });
  res.status(201).json({ id: f._id, name: f.name, mimeType, size: f.size });
});

r.get("/attachments/:id", async (req, res) => {
  if (!validId(req.params.id)) return res.status(404).end();
  const f = await Attachment.findOne(mine(req));
  if (!f) return res.status(404).json({ error: "File not found" });
  res.set({ "Content-Type": f.mimeType, "Cache-Control": "private, max-age=86400",
    "Content-Disposition": `inline; filename="${encodeURIComponent(f.name)}"` });
  res.send(f.data);
});

// Chat list: pinned chats first, then pages of 30 by last update. ?q= searches titles and messages.
r.get("/conversations", async (req, res) => {
  const q = String(req.query.q || "").trim().slice(0, 100);
  const before = req.query.before ? new Date(String(req.query.before)) : null;
  const filter = { user: req.userId };
  if (q) {
    const rx = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    filter.$or = [{ title: rx }, { "messages.content": rx }];
  }
  const fields = "title updatedAt pinned shareId";
  const pinned = before ? [] : await Conv.find({ ...filter, pinned: true }).select(fields).sort({ updatedAt: -1 }).limit(50);
  const items = await Conv.find({ ...filter, pinned: { $ne: true }, ...(before && !isNaN(before) ? { updatedAt: { $lt: before } } : {}) })
    .select(fields).sort({ updatedAt: -1 }).limit(31);
  res.json({ pinned, items: items.slice(0, 30), hasMore: items.length > 30 });
});

r.use("/conversations/:id", (req, res, next) =>
  validId(req.params.id) ? next() : res.status(404).json({ error: "Conversation not found" }));

r.get("/conversations/:id", async (req, res) => {
  const c = await Conv.findOne(mine(req));
  c ? res.json(c) : res.status(404).json({ error: "Conversation not found" });
});

// Rename and pin / unpin
r.patch("/conversations/:id", async (req, res) => {
  const set = {};
  if (typeof req.body.title === "string") {
    const t = req.body.title.trim().slice(0, 80);
    if (!t) return res.status(400).json({ error: "Title cannot be empty" });
    Object.assign(set, { title: t, titleEdited: true });
  }
  if (typeof req.body.pinned === "boolean") set.pinned = req.body.pinned;
  if (req.body.persona && PERSONAS[req.body.persona]) set.persona = req.body.persona;
  // timestamps:false keeps the chat's place in the list when it is only renamed or pinned
  const c = await Conv.findOneAndUpdate(mine(req), { $set: set }, { new: true, timestamps: false }).select("title pinned persona updatedAt");
  c ? res.json(c) : res.status(404).json({ error: "Conversation not found" });
});

r.delete("/conversations/:id", async (req, res) => {
  const c = await Conv.findOneAndDelete(mine(req));
  if (c) await Attachment.deleteMany({ conversation: c._id });
  res.json({ ok: true });
});

r.patch("/conversations/:id/messages/:mid/feedback", async (req, res) => {
  const value = [-1, 0, 1].includes(req.body.value) ? req.body.value : 0;
  if (!validId(req.params.mid)) return res.status(404).json({ error: "Message not found" });
  const c = await Conv.findOneAndUpdate({ ...mine(req), "messages._id": req.params.mid },
    { $set: { "messages.$.feedback": value } }, { timestamps: false });
  c ? res.json({ ok: true }) : res.status(404).json({ error: "Message not found" });
});

r.post("/conversations/:id/share", async (req, res) => {
  const c = await Conv.findOne(mine(req));
  if (!c) return res.status(404).json({ error: "Conversation not found" });
  c.shareId ||= randomUUID();
  await c.save({ timestamps: false });
  res.json({ shareId: c.shareId });
});

// Turns off the public link; the old link stops working.
r.delete("/conversations/:id/share", async (req, res) => {
  const c = await Conv.findOneAndUpdate(mine(req), { $unset: { shareId: 1 } }, { timestamps: false });
  c ? res.json({ ok: true }) : res.status(404).json({ error: "Conversation not found" });
});
export default r;
