// بحث معتمد من المجلس الأعلى للجامعات (قطاع العلوم الإنسانية).
const { Schema } = require("mongoose");

const councilResearchSchema = new Schema(
  {
    journalTitle: { type: String },
    journalUrl: { type: String },
    researchTitle: { type: String },
    researchUrl: { type: String },
    journal_ISSN: { type: String },
    publishDate: { type: Date },
    pageCountFrom: { type: String },
    pageCountTo: { type: String },
    DOIFactor: { type: String },
    impactFactor: { type: Number },
    councilRatingBand: {
      type: String,
      enum: ["7", "5-6", "3-4", "1-2"],
    },
    isSpecialized: { type: Boolean },
    file: { type: String },
    attachments: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: true },
);

const REQUIRED_FIELDS = [
  ["journalTitle", "يُرجى إدخال عنوان المجلة."],
  ["journalUrl", "يُرجى إدخال رابط المجلة."],
  ["researchTitle", "يُرجى إدخال عنوان البحث."],
  ["researchUrl", "يُرجى إدخال رابط البحث."],
  ["journal_ISSN", "يُرجى إدخال رقم المجلة."],
  ["publishDate", "يُرجى إدخال تاريخ النشر."],
  ["pageCountFrom", "يُرجى إدخال رقم الصفحة الابتدائية."],
  ["pageCountTo", "يُرجى إدخال رقم الصفحة النهائية."],
  ["DOIFactor", "يُرجى إدخال DOI."],
  ["impactFactor", "يُرجى إدخال معامل التأثير."],
  ["councilRatingBand", "يُرجى اختيار فئة المجلس الأعلى."],
  ["isSpecialized", "يُرجى تحديد ما إذا كانت المجلة متخصصة."],
];

const requiredUnlessDraft = function () {
  const parent = typeof this.parent === "function" ? this.parent() : null;
  return parent?.status !== "draft";
};

for (const [path, message] of REQUIRED_FIELDS) {
  councilResearchSchema.path(path).required(requiredUnlessDraft, message);
}

module.exports = councilResearchSchema;
