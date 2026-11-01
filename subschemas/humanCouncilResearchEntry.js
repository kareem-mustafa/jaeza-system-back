// عنصر بحث معتمد من المجلس الأعلى للجامعات (قطاع العلوم الإنسانية).
// الحقول مطابقة لاستمارة التقديرية/التشجيعية + مرفقات البحث الاختيارية.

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
    // فئة تقييم المجلس الأعلى: 7 / 5-6 / 3-4 / 1-2
    councilRatingBand: {
      type: String,
      enum: ["7", "5-6", "3-4", "1-2"],
    },
    // بحث مفهرس Scopus بدون فئة مجلس (3 درجات)
    isScopusIndexed: { type: Boolean },
    attachments: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: true },
);

module.exports = humanCouncilResearchEntrySchema;
