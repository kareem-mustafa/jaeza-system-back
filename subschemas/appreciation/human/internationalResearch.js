// بحث منشور في مجلة دولية (قطاع العلوم الإنسانية).
const { Schema } = require("mongoose");

const internationalResearchSchema = new Schema(
  {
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
    quartile: {
      type: String,
      enum: ["q1", "q2", "q3", "q4"],
    },
    researcherRole: {
      type: String,
      enum: ["وحيد", "مراسل", "مشارك"],
    },
    isScopusIndexed: { type: Boolean },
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
  ["publishDate", "يُرجى إدخال تاريخ النشر."],
  ["journal_ISSN", "يُرجى إدخال رقم المجلة."],
  ["pageCountFrom", "يُرجى إدخال رقم الصفحة الابتدائية."],
  ["pageCountTo", "يُرجى إدخال رقم الصفحة النهائية."],
  ["DOIFactor", "يُرجى إدخال DOI."],
  ["impactFactor", "يُرجى إدخال معامل التأثير."],
  ["isSpecialized", "يُرجى تحديد ما إذا كانت المجلة متخصصة."],
  ["researcherRole", "يُرجى اختيار دور الباحث."],
  ["isScopusIndexed", "يُرجى تحديد ما إذا كان البحث مفهرسًا في Scopus."],
];

const requiredUnlessDraft = function () {
  const parent = typeof this.parent === "function" ? this.parent() : null;
  return parent?.status !== "draft";
};

for (const [path, message] of REQUIRED_FIELDS) {
  internationalResearchSchema.path(path).required(requiredUnlessDraft, message);
}

internationalResearchSchema.path("quartile").required(function quartileForScopus() {
  const parent = typeof this.parent === "function" ? this.parent() : null;
  return parent?.status !== "draft" && this.isScopusIndexed === true;
}, "يُرجى اختيار الربع.");

module.exports = internationalResearchSchema;
