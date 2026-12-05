import { Router } from "express";
import auth, { isAdmin } from "../middleware/auth.js";
import User from "../models/User.js";
import Conv from "../models/Conversation.js";
import { Doc } from "../models/Document.js";

const r = Router();
r.use(auth, async (req, res, next) =>
  isAdmin(await User.findById(req.userId).select("email")) ? next() : res.status(403).json({ error: "Admins only" }));

r.get("/stats", async (req, res) => {
  const days = 14;
  const since = new Date(); since.setUTCHours(0, 0, 0, 0); since.setUTCDate(since.getUTCDate() - (days - 1));
  const day = (field) => ({ $dateToString: { format: "%Y-%m-%d", date: field } });

  const [users, newUsers, convs, docs, msgStats, perDay, bad] = await Promise.all([
    User.countDocuments(),
    User.aggregate([{ $match: { createdAt: { $gte: since } } }, { $group: { _id: day("$createdAt"), n: { $sum: 1 } } }]),
    Conv.countDocuments(),
    Doc.countDocuments(),
    Conv.aggregate([{ $unwind: "$messages" }, { $group: { _id: null,
      questions: { $sum: { $cond: [{ $eq: ["$messages.role", "user"] }, 1, 0] } },
      up: { $sum: { $cond: [{ $eq: ["$messages.feedback", 1] }, 1, 0] } },
      down: { $sum: { $cond: [{ $eq: ["$messages.feedback", -1] }, 1, 0] } } } }]),
    Conv.aggregate([{ $unwind: "$messages" },
      { $match: { "messages.role": "user", "messages.createdAt": { $gte: since } } },
      { $group: { _id: day("$messages.createdAt"), n: { $sum: 1 } } }]),
    // Most recent thumbs-down answers with the question that led to them
    Conv.aggregate([{ $project: { title: 1, messages: 1 } }, { $unwind: { path: "$messages", includeArrayIndex: "i" } },
      { $match: { "messages.feedback": -1 } }, { $sort: { "messages.updatedAt": -1 } }, { $limit: 10 },
      { $lookup: { from: "conversations", localField: "_id", foreignField: "_id", as: "c" } },
      { $project: { title: 1, answer: { $substrCP: ["$messages.content", 0, 300] }, at: "$messages.updatedAt",
        question: { $arrayElemAt: [{ $arrayElemAt: ["$c.messages.content", 0] }, { $subtract: ["$i", 1] }] } } }]),
  ]);

  const series = (rows) => {
    const m = new Map(rows.map((x) => [x._id, x.n]));
    return Array.from({ length: days }, (_, k) => {
      const d = new Date(since); d.setUTCDate(d.getUTCDate() + k);
      const key = d.toISOString().slice(0, 10);
      return { day: key, n: m.get(key) || 0 };
    });
  };
  const s = msgStats[0] || { questions: 0, up: 0, down: 0 };
  res.json({
    totals: { users, conversations: convs, questions: s.questions, documents: docs, up: s.up, down: s.down },
    questionsPerDay: series(perDay), newUsersPerDay: series(newUsers),
    badAnswers: bad.map((b) => ({ title: b.title, question: (b.question || "").slice(0, 200), answer: b.answer, at: b.at })),
  });
});
export default r;
