const mongoose = require("mongoose");

const ALLOWED_CATEGORIES = [
  "invoiceFile",
  "confirmationFile",
  "declarationFile",
  "journalFile",
  "certificateFile",
  "other",
];

const attachmentSchema = new mongoose.Schema(
  {
    originalName: { type: String, required: true },
    storedName: { type: String, required: true },
    path: { type: String, required: true },
    url: { type: String, required: true },
    mimeType: { type: String, required: true },
    size: { type: Number, required: true },
    category: {
      type: String,
      enum: ALLOWED_CATEGORIES,
      default: "other",
    },
    application: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Application",
      required: true,
      index: true,
    },
    uploadedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Attachment", attachmentSchema);
module.exports.ALLOWED_CATEGORIES = ALLOWED_CATEGORIES;