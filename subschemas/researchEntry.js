// النشر العلمى فى العلوم الانسانية والتربوية والتجارية
const { Schema } = require("mongoose");

const researchEntrySchema = new Schema(
  {
    tier: {
      type: String,
      enum: [
        "isFromOneToThree",
        "isFromFourToSeven",
        "isGlobalOrInternational",
        "isScopusDrafted",
        "isWosDrafted",
      ],
      required: true,
    },
    journalTitle: { type: String, required: true },
    journalUrl: { type: String },
    researchTitle: { type: String, required: true },
    researchUrl: { type: String },
    // مؤلفو البحث بقوا مراجع للـAuthor بدل نص حر.
    researchAuthors: [{ type: Schema.Types.ObjectId, ref: "Author" }],
    publishDate: { type: Date },
    journal_ISSN: { type: String },
    pageCountFrom: { type: String },
    pageCountTo: { type: String },
    journalRole: {
      type: String,
      enum: ["باحث اول", "باحث مراسل", "غير ذلك"],
    },
  },
  { _id: false },
);

module.exports = researchEntrySchema;
