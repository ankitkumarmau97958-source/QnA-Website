import jwt from "jsonwebtoken";
export const sign = (res, id) =>
  res.cookie("token", jwt.sign({ id }, process.env.JWT_SECRET, { expiresIn: "7d" }), {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 7 * 864e5,
  });
export default function auth(req, res, next) {
  try { req.userId = jwt.verify(req.cookies.token, process.env.JWT_SECRET).id; next(); }
  catch { res.status(401).json({ error: "Please log in to continue" }); }
}

// Admins are listed by email in ADMIN_EMAILS (comma separated).
export const isAdmin = (u) =>
  (process.env.ADMIN_EMAILS || "").toLowerCase().split(",").map((s) => s.trim()).filter(Boolean).includes(u?.email);
export const dailyLimit = () => Number(process.env.DAILY_QUESTION_LIMIT || 50);
export const today = () => new Date().toISOString().slice(0, 10);
