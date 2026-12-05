import mongoose from "mongoose";
const { ObjectId } = mongoose.Schema.Types;
// "My documents" library: a file is split into chunks, and each chunk stores its embedding for search.
export const Doc = mongoose.model("Document", new mongoose.Schema({
  user: { type: ObjectId, ref: "User", required: true, index: true },
  name: String,
  size: Number,
  chunks: Number,
}, { timestamps: true }));

export const Chunk = mongoose.model("Chunk", new mongoose.Schema({
  user: { type: ObjectId, ref: "User", required: true, index: true },
  doc: { type: ObjectId, ref: "Document", required: true, index: true },
  text: String,
  embedding: [Number],
}));
