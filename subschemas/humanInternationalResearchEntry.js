const { Schema } = require("mongoose");

const humanInternationalResearchEntrySchema = new Schema(
  {
    researchAuthors: [{ type: Schema.Types.ObjectId, ref: "Author" }],
    journalTitle: { type: String, required: true },
    journalUrl: { type: String },
    researchTitle: { type: String, required: true },
    researchUrl: { type: String },
    publishDate: { type: Date, required: true },
    journal_ISSN: { type: String },
    pageCountFrom: { type: String },
    pageCountTo: { type: String },
    DOIFactor: { type: String },
    impactFactor: { type: Number },
    isSpecialized: { type: Boolean, required: true },
    quartile: {
      type: String,
      enum: ["q1", "q2", "q3", "q4"],
      required: true,
    },
    researcherRole: {
      type: String,
      enum: ["وحيد", "مراسل", "مشارك"],
      required: true,
    },
  },
  { _id: false },
);

module.exports = humanInternationalResearchEntrySchema;
