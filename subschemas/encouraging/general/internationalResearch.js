// بحث منشور في مجلة دولية (القطاع العلمي).
const { Schema } = require("mongoose");

const internationalResearchSchema = new Schema(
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
    quartile: {
      type: String,
      enum: ["q1", "q2", "q3", "q4"],
    },
    researcherRole: {
      type: String,
      enum: ["first_author", "corresponding_author", "other"],
    },
    isWosIndexed: { type: Boolean },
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
  ["quartile", "يُرجى اختيار الربع."],
  ["researcherRole", "يُرجى اختيار دور الباحث."],
  ["isWosIndexed", "يُرجى تحديد ما إذا كانت المجلة مصنفة في Web of Science."],
];

const requiredUnlessDraft = function () {
  const parent = typeof this.parent === "function" ? this.parent() : null;
  return parent?.status !== "draft";
};

for (const [path, message] of REQUIRED_FIELDS) {
  internationalResearchSchema.path(path).required(requiredUnlessDraft, message);
}

module.exports = internationalResearchSchema;
