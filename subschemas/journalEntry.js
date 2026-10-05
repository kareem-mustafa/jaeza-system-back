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
    impactFactor: { type: Number, },
    researchTitle: { type: String, required: true },
    researchUrl: { type: String },
    // مؤلفو البحث بقوا مراجع للـAuthor بدل نص حر.
    researchAuthors: [{ type: Schema.Types.ObjectId, ref: "Author" }],
    publishDate: { type: Date },
    journal_ISSN: { type: String },
    pageCountFrom: { type: String },
    pageCountTo: { type: String },
    DOIFactor: { type: String },
  },
  { _id: true },
);

module.exports = journalEntrySchema;
