const { Schema } = require("mongoose");

const journalEntrySchema = new Schema(
  {
    _id: { type: Schema.Types.ObjectId, auto: true },
    // مؤلفو البحث بقوا مراجع للـAuthor بدل نص حر.
    researchAuthors: [{ type: Schema.Types.ObjectId, ref: "Author" }],
    journalTitle: { type: String, required: true },
    journalUrl: { type: String },
    isDrafted: { type: Boolean },
    impactFactor: { type: Number },
    journalRole: {
      type: String,
      enum: ["باحث اول", "باحث مراسل", "غير ذلك"],
    },
    researchTitle: { type: String, required: true },
    researchUrl: { type: String },
    publishDate: { type: Date },
    journal_ISSN: { type: String },
    pageCountFrom: { type: String },
    pageCountTo: { type: String },
    DOIFactor: { type: String },
    wosClassification: {
      active: { type: Boolean, default: false },
      wosQuartile: { type: String, enum: ["q1", "q2", "q3", "q4", "other"] },
    },
    scopusClassification: {
      active: { type: Boolean, default: false },
      scopusQuartile: { type: String, enum: ["q1", "q2", "q3", "q4", "other"] },
    },
  },
  { _id: true },
);

module.exports = journalEntrySchema;
