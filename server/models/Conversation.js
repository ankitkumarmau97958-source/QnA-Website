import mongoose from "mongoose";
const { ObjectId } = mongoose.Schema.Types;
const message = new mongoose.Schema({
  role: { type: String, enum: ["user", "model"], required: true },
  content: { type: String, default: "" },
  feedback: { type: Number, enum: [-1, 0, 1], default: 0 },
  attachments: [{ _id: false, file: { type: ObjectId, ref: "Attachment" }, name: String, mimeType: String }],
  sources: [{ _id: false, title: String, uri: String, kind: { type: String, enum: ["web", "doc"] } }],
  followups: [String],
}, { timestamps: true });
const conversation = new mongoose.Schema({
  user: { type: ObjectId, ref: "User", required: true },
  title: String,
  titleEdited: { type: Boolean, default: false },
  pinned: { type: Boolean, default: false },
  persona: { type: String, default: "default" },
  messages: [message],
  shareId: { type: String, unique: true, sparse: true },
}, { timestamps: true });
conversation.index({ user: 1, pinned: -1, updatedAt: -1 });
export default mongoose.model("Conversation", conversation);
