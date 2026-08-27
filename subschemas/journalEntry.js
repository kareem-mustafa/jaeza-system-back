const { Schema } = require("mongoose");

const journalEntrySchema = new Schema(
  {
    journalTitle: { type: String, required: true },
    journalUrl: { type: String },
    isDrafted: { type: Boolean },
    wosClassification: {
      active: { type: Boolean, default: false },
      wosQuartile: { type: String, enum: ["q1", "q2", "q3", "q4", "other"] },
    },
    scopusClassification: {
      active: { type: Boolean, default: false },
      scopusQuartile: { type: String, enum: ["q1", "q2", "q3", "q4", "other"] },
    },
    journalRole: {
      type: String,
      enum: ["باحث اول", "باحث مراسل", "غير ذلك"],
    },
    impactFactor: { type: Number, min: 0, max: 10 },
    researchTitle: { type: String, required: true },
    researchUrl: { type: String },
    researchAuthors: [{ type: String }],
    publishDate: { type: Date },
    journalId: { type: String },
    pageCountFrom: { type: String },
    pageCountTo: { type: String },
    DOIFactor: { type: String },
    researchStatus: {
      type: String,
      enum: ["مرفوض", "مقبول"],
      default: "مرفوض",
    },
    status: {
      type: String,
      enum: ["pending", "accepted", "rejected"],
      default: "pending",
    },
    rejectionReason: { type: String },
  },
  { _id: false },
);

module.exports = journalEntrySchema;
