import { Router } from "express";
import rateLimit from "express-rate-limit";
import { randomUUID } from "crypto";
import auth from "../middleware/auth.js";
import Conv from "../models/Conversation.js";
import { streamAnswer } from "../services/gemini.js";

const r = Router();
const mine = (req) => ({ _id: req.params.id, user: req.userId });

// Public: read-only shared chat
r.get("/shared/:shareId", async (req, res) => {
  const c = await Conv.findOne({ shareId: req.params.shareId }).select("title messages.role messages.content");
  c ? res.json(c) : res.status(404).json({ error: "This shared chat does not exist or was removed" });
});

r.use(auth);

// Ask / regenerate: streams the answer as Server-Sent Events
r.post("/ask", rateLimit({ windowMs: 60000, limit: 20, keyGenerator: (req) => req.userId,
  message: { error: "Too many questions. Wait a minute and try again." } }), async (req, res) => {
  const { question, conversationId, regenerate } = req.body;
  let c = null;
  if (conversationId) {
    c = await Conv.findOne({ _id: conversationId, user: req.userId });
    if (!c) return res.status(404).json({ error: "Conversation not found" });
  }
  if (regenerate) {
    if (c?.messages.at(-1)?.role !== "model") return res.status(400).json({ error: "Nothing to regenerate" });
    c.messages.pop();
  } else {
    const q = (question || "").trim();
    if (!q || q.length > 4000) return res.status(400).json({ error: "Question must be 1 to 4000 characters" });
    c ||= new Conv({ user: req.userId, title: q.slice(0, 60) });
    c.messages.push({ role: "user", content: q });
  }

  res.set({ "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive" });
  res.flushHeaders();
  const send = (o) => res.write(`data: ${JSON.stringify(o)}\n\n`);
  send({ conversationId: c._id });

  let full = "", closed = false;
  res.on("close", () => { closed = true; });
  try {
    const history = c.messages.slice(-10).map((m) => ({ role: m.role, parts: [{ text: m.content }] }));
    for await (const t of streamAnswer(history)) {
      if (closed) break;
      full += t;
      send({ t });
    }
  } catch (e) {
    console.error(e);
    send({ error: "Gemini could not answer right now. Try again in a moment." });
  }
  if (full) c.messages.push({ role: "model", content: full });
  await c.save();
  send({ done: true, messageId: full ? c.messages.at(-1)._id : null });
  res.end();
});

r.get("/conversations", async (req, res) =>
  res.json(await Conv.find({ user: req.userId }).select("title updatedAt").sort({ updatedAt: -1 }).limit(50)));

r.get("/conversations/:id", async (req, res) => {
  const c = await Conv.findOne(mine(req));
  c ? res.json(c) : res.status(404).json({ error: "Conversation not found" });
});

r.delete("/conversations/:id", async (req, res) => {
  await Conv.deleteOne(mine(req));
  res.json({ ok: true });
});

r.patch("/conversations/:id/messages/:mid/feedback", async (req, res) => {
  const value = [-1, 0, 1].includes(req.body.value) ? req.body.value : 0;
  const c = await Conv.findOneAndUpdate({ ...mine(req), "messages._id": req.params.mid }, { $set: { "messages.$.feedback": value } });
  c ? res.json({ ok: true }) : res.status(404).json({ error: "Message not found" });
});

r.post("/conversations/:id/share", async (req, res) => {
  const c = await Conv.findOne(mine(req));
  if (!c) return res.status(404).json({ error: "Conversation not found" });
  c.shareId ||= randomUUID();
  await c.save();
  res.json({ shareId: c.shareId });
});
export default r;
