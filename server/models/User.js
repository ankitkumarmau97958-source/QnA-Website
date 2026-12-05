import mongoose from "mongoose";
export default mongoose.model("User", new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 80 },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  passwordHash: String,                         // empty for Google-only accounts
  googleId: { type: String, index: true, sparse: true },
  emailVerified: { type: Boolean, default: false },
  instructions: { type: String, default: "", maxlength: 1500 }, // custom instructions added to every chat
  usage: { day: String, count: { type: Number, default: 0 } },  // daily question counter
  verifyHash: String,
  resetHash: String,
  resetExpires: Date,
}, { timestamps: true }));
