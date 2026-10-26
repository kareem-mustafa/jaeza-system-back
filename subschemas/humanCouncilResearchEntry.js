const { Schema } = require("mongoose");

const humanCouncilResearchEntrySchema = new Schema(
  {
    researchAuthors: [{ type: Schema.Types.ObjectId, ref: "Author" }],
    journalTitle: { type: String },
    journalUrl: { type: String },
    researchTitle: { type: String },
    researchUrl: { type: String },
    publishDate: { type: Date },
    journal_ISSN: { type: String },
    pageCountFrom: { type: String },
    pageCountTo: { type: String },
    DOIFactor: { type: String },
    impactFactor: { type: Number },
    isSpecialized: { type: Boolean },
    councilRatingBand: {
      type: String,
      enum: ["7", "5-6", "3-4", "1-2"],
    },
  },
  { _id: false },
);

module.exports = humanCouncilResearchEntrySchema;
