import "dotenv/config";
import express from "express";
import mongoose from "mongoose";
import dns from "node:dns";
import cookieParser from "cookie-parser";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import auth from "./routes/auth.js";
import qna from "./routes/qna.js";
import docs from "./routes/docs.js";
import admin from "./routes/admin.js";

const app = express();
app.set("trust proxy", 1);
app.use(helmet());
app.use(cors({ origin: process.env.CLIENT_URL, credentials: true }));
// File uploads (sent as base64) get a bigger body limit than everything else.
app.use(["/api/qna/attachments", "/api/docs"], express.json({ limit: "4.4mb" }));
app.use(express.json({ limit: "32kb" }));
app.use(cookieParser());

app.get("/api/health", (req, res) => res.json({ ok: true }));

// Some PCs use a local DNS (VPN, ad-blocker) that refuses the SRV lookup mongodb+srv:// links need.
// If that happens, look the database up through public DNS instead.
async function connectDb() {
  try { await mongoose.connect(process.env.MONGO_URI); }
  catch (e) {
    if (e?.syscall !== "querySrv") throw e;
    console.warn("DNS could not find the database; retrying with public DNS (8.8.8.8, 1.1.1.1)");
    dns.setServers(["8.8.8.8", "1.1.1.1"]);
    await mongoose.connect(process.env.MONGO_URI);
  }
}

// Reuse one database connection between requests
let connecting;
app.use(async (req, res, next) => {
  try { connecting ||= connectDb(); await connecting; next(); }
  catch (e) { connecting = null; next(e); }
});

app.use("/api/auth", rateLimit({ windowMs: 15 * 60 * 1000, limit: 100 }), auth);
app.use("/api/qna", qna);
app.use("/api/docs", docs);
app.use("/api/admin", admin);
app.use((err, req, res, next) => {
  console.error(err);
  if (res.headersSent) return res.end();
  const status = err.status || err.statusCode || 500;
  res.status(status).json({ error: status === 413 ? "That file is too big" : status < 500 ? err.message : "Server error. Please try again." });
});

if (!process.env.VERCEL && process.env.NODE_ENV !== "test") app.listen(process.env.PORT || 5000, () => console.log("API running"));
export default app;
