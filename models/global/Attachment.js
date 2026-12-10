// نموذج Mongoose لـمشترك: model Attachment، الحقول: _id، applicationId، journalEntryId، itemId، itemType، fileName، originalName، url.
const mongoose = require("mongoose");

const RESEARCH_FILE_CATEGORIES = [
  "invoiceFile",
  "confirmationFile",
  "declarationFile",
  "journalFile",
  "certificateFile",
  "other",
];


const ITEM_FILE_CATEGORIES = ["file"];

const ALLOWED_CATEGORIES = [...RESEARCH_FILE_CATEGORIES, ...ITEM_FILE_CATEGORIES];

const attachmentSchema = new mongoose.Schema(
  {
    _id: { type: mongoose.Schema.Types.ObjectId, auto: true },
    applicationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "ScientificPublishingApplication",
      index: true,
    },
    journalEntryId: { type: mongoose.Schema.Types.ObjectId, index: true },
    itemId: { type: mongoose.Schema.Types.ObjectId },
    
    itemType: { type: String },
    
    fileName: { type: String, required: true },
    originalName: { type: String },
    url: { type: String, required: true },
    label: { type: String },
    mimeType: { type: String, required: true },
    category: { type: String, enum: ALLOWED_CATEGORIES, default: "other" },
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true },
);

attachmentSchema.index({ applicationId: 1, journalEntryId: 1, category: 1 });
attachmentSchema.index({ applicationId: 1, itemType: 1, itemId: 1 });
attachmentSchema.index({ applicationId: 1, url: 1 });


const Attachment = mongoose.models.Attachment || mongoose.model("Attachment", attachmentSchema);

module.exports = Attachment;
module.exports.ALLOWED_CATEGORIES = ALLOWED_CATEGORIES;
module.exports.RESEARCH_FILE_CATEGORIES = RESEARCH_FILE_CATEGORIES;
module.exports.ITEM_FILE_CATEGORIES = ITEM_FILE_CATEGORIES;
