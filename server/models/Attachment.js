import mongoose from "mongoose";
const { ObjectId } = mongoose.Schema.Types;
// A file attached to a question (image, PDF or text). Kept apart from the chat so chats stay small.
export default mongoose.model("Attachment", new mongoose.Schema({
  user: { type: ObjectId, ref: "User", required: true, index: true },
  conversation: { type: ObjectId, ref: "Conversation", default: null, index: true },
  name: String,
  mimeType: String,
  size: Number,
  data: Buffer,
}, { timestamps: true }));
