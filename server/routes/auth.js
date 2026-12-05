import { Router } from "express";
import bcrypt from "bcryptjs";
import { createHash, randomBytes } from "crypto";
import User from "../models/User.js";
import Conv from "../models/Conversation.js";
import Attachment from "../models/Attachment.js";
import { Doc, Chunk } from "../models/Document.js";
import auth, { sign, isAdmin, dailyLimit, today } from "../middleware/auth.js";
import { sendMail, mailEnabled, appUrl } from "../services/mail.js";

const r = Router();
const hash = (t) => createHash("sha256").update(t).digest("hex");
const token = () => randomBytes(32).toString("hex");
const validEmail = (e) => /^\S+@\S+\.\S+$/.test(e || "");
const pub = (u) => ({
  id: u._id, name: u.name, email: u.email, emailVerified: u.emailVerified, instructions: u.instructions,
  hasPassword: Boolean(u.passwordHash), google: Boolean(u.googleId), isAdmin: isAdmin(u),
  usage: { count: u.usage?.day === today() ? u.usage.count : 0, limit: isAdmin(u) ? null : dailyLimit() },
});

async function sendVerify(u) {
  const t = token();
  u.verifyHash = hash(t);
  await u.save();
  return sendMail(u.email, "Confirm your email for QnA", `Hi ${u.name}, please confirm your email address.`,
    "Confirm email", `${appUrl()}/verify/${t}`).catch((e) => console.error("Mail error:", e.message));
}

// Tells the web app which sign-in options are switched on.
r.get("/config", (req, res) => res.json({ googleClientId: process.env.GOOGLE_CLIENT_ID || null, emailEnabled: mailEnabled }));

r.post("/signup", async (req, res) => {
  const { name, email, password } = req.body;
  if (!name?.trim() || !validEmail(email) || (password || "").length < 6)
    return res.status(400).json({ error: "Enter your name, a valid email, and a password of 6+ characters" });
  if (await User.findOne({ email: email.toLowerCase() }))
    return res.status(409).json({ error: "This email is already registered. Log in instead." });
  const u = await User.create({ name, email, passwordHash: await bcrypt.hash(password, 12) });
  await sendVerify(u);
  sign(res, u._id);
  res.status(201).json(pub(u));
});

r.post("/login", async (req, res) => {
  const { email, password } = req.body;
  const u = await User.findOne({ email: (email || "").toLowerCase() });
  if (u && !u.passwordHash) return res.status(400).json({ error: "This account uses Google sign-in. Use the Google button." });
  if (!u || !(await bcrypt.compare(password || "", u.passwordHash)))
    return res.status(401).json({ error: "Email or password is incorrect" });
  sign(res, u._id);
  res.json(pub(u));
});

// Google sign-in: the browser gets an ID token from Google, and we check it with Google before trusting it.
r.post("/google", async (req, res) => {
  const id = process.env.GOOGLE_CLIENT_ID;
  if (!id) return res.status(400).json({ error: "Google sign-in is not set up" });
  const g = await fetch("https://oauth2.googleapis.com/tokeninfo?id_token=" + encodeURIComponent(req.body.credential || ""))
    .then((x) => (x.ok ? x.json() : null)).catch(() => null);
  if (!g || g.aud !== id || g.email_verified !== "true") return res.status(401).json({ error: "Google sign-in failed. Try again." });
  let u = await User.findOne({ $or: [{ googleId: g.sub }, { email: g.email.toLowerCase() }] });
  if (!u) u = new User({ name: g.name || g.email.split("@")[0], email: g.email });
  u.googleId = g.sub;
  u.emailVerified = true;
  await u.save();
  sign(res, u._id);
  res.json(pub(u));
});

r.post("/logout", (req, res) => { res.clearCookie("token"); res.json({ ok: true }); });

r.post("/forgot", async (req, res) => {
  const u = validEmail(req.body.email) && await User.findOne({ email: req.body.email.toLowerCase() });
  if (u) {
    const t = token();
    u.resetHash = hash(t);
    u.resetExpires = new Date(Date.now() + 60 * 60 * 1000);
    await u.save();
    await sendMail(u.email, "Reset your QnA password", "Use this link within 1 hour to choose a new password.",
      "Reset password", `${appUrl()}/reset/${t}`).catch((e) => console.error("Mail error:", e.message));
  }
  // Same answer either way, so nobody can find out which emails are registered.
  res.json({ ok: true, emailEnabled: mailEnabled });
});

r.post("/reset", async (req, res) => {
  const { token: t, password } = req.body;
  if ((password || "").length < 6) return res.status(400).json({ error: "Password must be 6+ characters" });
  const u = await User.findOne({ resetHash: hash(t || ""), resetExpires: { $gt: new Date() } });
  if (!u) return res.status(400).json({ error: "This reset link is invalid or has expired. Ask for a new one." });
  u.passwordHash = await bcrypt.hash(password, 12);
  u.resetHash = u.resetExpires = undefined;
  u.emailVerified = true; // they proved they own the inbox
  await u.save();
  sign(res, u._id);
  res.json(pub(u));
});

r.post("/verify", async (req, res) => {
  const u = await User.findOne({ verifyHash: hash(req.body.token || "") });
  if (!u) return res.status(400).json({ error: "This link is invalid or was already used." });
  u.emailVerified = true;
  u.verifyHash = undefined;
  await u.save();
  res.json({ ok: true });
});

r.use(auth);
const me = async (req, res) => {
  const u = await User.findById(req.userId);
  if (!u) { res.status(401).json({ error: "Please log in to continue" }); return null; }
  return u;
};

r.get("/me", async (req, res) => { const u = await me(req, res); if (u) res.json(pub(u)); });

r.post("/verify/resend", async (req, res) => {
  const u = await me(req, res); if (!u) return;
  if (u.emailVerified) return res.json({ ok: true });
  const sent = await sendVerify(u);
  res.json({ ok: true, sent: Boolean(sent) });
});

r.patch("/me", async (req, res) => {
  const u = await me(req, res); if (!u) return;
  const { name, instructions } = req.body;
  if (name !== undefined) {
    if (!String(name).trim()) return res.status(400).json({ error: "Name cannot be empty" });
    u.name = String(name).trim().slice(0, 80);
  }
  if (instructions !== undefined) u.instructions = String(instructions).slice(0, 1500);
  await u.save();
  res.json(pub(u));
});

r.post("/me/password", async (req, res) => {
  const u = await me(req, res); if (!u) return;
  const { current, password } = req.body;
  if ((password || "").length < 6) return res.status(400).json({ error: "New password must be 6+ characters" });
  if (u.passwordHash && !(await bcrypt.compare(current || "", u.passwordHash)))
    return res.status(400).json({ error: "Current password is incorrect" });
  u.passwordHash = await bcrypt.hash(password, 12);
  await u.save();
  res.json(pub(u));
});

r.delete("/me", async (req, res) => {
  const u = await me(req, res); if (!u) return;
  if (u.passwordHash && !(await bcrypt.compare(req.body.password || "", u.passwordHash)))
    return res.status(400).json({ error: "Password is incorrect" });
  const q = { user: u._id };
  await Promise.all([Conv.deleteMany(q), Attachment.deleteMany(q), Doc.deleteMany(q), Chunk.deleteMany(q)]);
  await u.deleteOne();
  res.clearCookie("token");
  res.json({ ok: true });
});
export default r;
