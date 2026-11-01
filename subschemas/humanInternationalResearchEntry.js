// عنصر بحث منشور في مجلة دولية (قطاع العلوم الإنسانية).
// الحقول مطابقة لاستمارة التقديرية/التشجيعية + أدوار الباحث + مرفقات البحث.

const { Schema } = require("mongoose");

const humanInternationalResearchEntrySchema = new Schema(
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
    // الربع: q1 / q2 / q3 / q4
    quartile: {
      type: String,
      enum: ["q1", "q2", "q3", "q4"],
    },
    // الدور الأساسي في جدول النشر
    researcherRole: {
      type: String,
      enum: ["وحيد", "مراسل", "مشارك"],
    },
    // يجوز أن يكون الباحث أول ومراسلًا في نفس الوقت (0.5 إضافية في التشجيعية)
    researcherRoles: {
      type: [{ type: String, enum: ["باحث اول", "باحث مراسل", "غير ذلك"] }],
      default: undefined,
    },
    isFirstAuthor: { type: Boolean },
    isCorrespondingAuthor: { type: Boolean },
    // بحث مفهرس Scopus بدون ربع (3 درجات)
    isScopusIndexed: { type: Boolean },
    // فئة المجلس الأعلى إن وُجدت (تُستخدم في قسم التقييم العلمي للتشجيعية)
    councilRatingBand: {
      type: String,
      enum: ["7", "5-6", "3-4", "1-2"],
    },
    attachments: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: true },
);

module.exports = humanInternationalResearchEntrySchema;
