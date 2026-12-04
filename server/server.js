import "dotenv/config";
import express from "express";
import mongoose from "mongoose";
import cookieParser from "cookie-parser";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import auth from "./routes/auth.js";
import qna from "./routes/qna.js";

const app = express();
app.set("trust proxy", 1);
app.use(helmet());
app.use(cors({ origin: process.env.CLIENT_URL, credentials: true }));
app.use(express.json({ limit: "10kb" }));
app.use(cookieParser());

app.get("/api/health", (req, res) => res.json({ ok: true }));

// Reuse one database connection between requests
let connecting;
app.use(async (req, res, next) => {
  try { connecting ||= mongoose.connect(process.env.MONGO_URI); await connecting; next(); }
  catch (e) { connecting = null; next(e); }
});

app.use("/api/auth", rateLimit({ windowMs: 15 * 60 * 1000, limit: 50 }), auth);
app.use("/api/qna", qna);
app.use((err, req, res, next) => {
  console.error(err);
  if (res.headersSent) return res.end();
  res.status(err.status || 500).json({ error: err.message || "Server error" });
});

if (!process.env.VERCEL) app.listen(process.env.PORT || 5000, () => console.log("API running"));
export default app;