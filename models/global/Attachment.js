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
    url: { type: String, required: true },
    fileName: { type: String, required: true },
    mimeType: { type: String, required: true },
    category: {
      type: String,
      enum: ALLOWED_CATEGORIES,
      default: "other",
    },
    uploadedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    },
    applicationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "ScientificPublishingApplication",
      index: true,
    },
    journalEntryId: {
      type: mongoose.Schema.Types.ObjectId,
      index: true,
    },
  },
  { timestamps: true }
);

attachmentSchema.index(
  { applicationId: 1, journalEntryId: 1, category: 1 },
  { unique: true, sparse: true }
);

module.exports = mongoose.model("Attachment", attachmentSchema);
module.exports.ALLOWED_CATEGORIES = ALLOWED_CATEGORIES;