import jwt from "jsonwebtoken";
export const sign = (res, id) =>
  res.cookie("token", jwt.sign({ id }, process.env.JWT_SECRET, { expiresIn: "7d" }), {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 7 * 864e5,
  });
export default function auth(req, res, next) {
  try { req.userId = jwt.verify(req.cookies.token, process.env.JWT_SECRET).id; next(); }
  catch { res.status(401).json({ error: "Please log in to continue" }); }
}
