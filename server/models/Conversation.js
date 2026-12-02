import mongoose from "mongoose";
const message = new mongoose.Schema({
  role: { type: String, enum: ["user", "model"], required: true },
  content: { type: String, default: "" },
  feedback: { type: Number, enum: [-1, 0, 1], default: 0 },
}, { timestamps: true });
const conversation = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  title: String,
  messages: [message],
  shareId: { type: String, unique: true, sparse: true },
}, { timestamps: true });
conversation.index({ user: 1, updatedAt: -1 });
export default mongoose.model("Conversation", conversation);
