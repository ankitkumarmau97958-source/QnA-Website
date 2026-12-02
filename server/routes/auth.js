import { Router } from "express";
import bcrypt from "bcryptjs";
import User from "../models/User.js";
import auth, { sign } from "../middleware/auth.js";

const r = Router();
const pub = (u) => ({ id: u._id, name: u.name, email: u.email });

r.post("/signup", async (req, res) => {
  const { name, email, password } = req.body;
  if (!name?.trim() || !/^\S+@\S+\.\S+$/.test(email || "") || (password || "").length < 6)
    return res.status(400).json({ error: "Enter your name, a valid email, and a password of 6+ characters" });
  if (await User.findOne({ email: email.toLowerCase() }))
    return res.status(409).json({ error: "This email is already registered. Log in instead." });
  const u = await User.create({ name, email, passwordHash: await bcrypt.hash(password, 12) });
  sign(res, u._id);
  res.status(201).json(pub(u));
});

r.post("/login", async (req, res) => {
  const { email, password } = req.body;
  const u = await User.findOne({ email: (email || "").toLowerCase() });
  if (!u || !(await bcrypt.compare(password || "", u.passwordHash)))
    return res.status(401).json({ error: "Email or password is incorrect" });
  sign(res, u._id);
  res.json(pub(u));
});

r.post("/logout", (req, res) => { res.clearCookie("token"); res.json({ ok: true }); });

r.get("/me", auth, async (req, res) => {
  const u = await User.findById(req.userId);
  u ? res.json(pub(u)) : res.status(401).json({ error: "Please log in to continue" });
});
export default r;
