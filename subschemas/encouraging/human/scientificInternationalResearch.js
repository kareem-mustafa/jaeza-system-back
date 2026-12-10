// بحث دولي للتقييم العلمي (قطاع العلوم الإنسانية): نفس بيانات البحث الدولي مع اختيار التصنيف.
const { Schema } = require("mongoose");

const scientificInternationalResearchSchema = new Schema(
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
    classification: {
      type: String,
      enum: ["scopusWos", "council"],
    },
    councilRatingBand: {
      type: String,
      enum: ["1-3", "4-7"],
    },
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
  ["classification", "يُرجى اختيار تصنيف البحث."],
];

const requiredUnlessDraft = function () {
  const parent = typeof this.parent === "function" ? this.parent() : null;
  return parent?.status !== "draft";
};

for (const [path, message] of REQUIRED_FIELDS) {
  scientificInternationalResearchSchema.path(path).required(requiredUnlessDraft, message);
}

scientificInternationalResearchSchema.path("quartile").required(function quartileForScopus() {
  const parent = typeof this.parent === "function" ? this.parent() : null;
  return (
    parent?.status !== "draft" &&
    this.classification === "scopusWos" &&
    this.isScopusIndexed === true
  );
}, "يُرجى اختيار الربع.");

scientificInternationalResearchSchema.path("councilRatingBand").required(function councilBandForCouncil() {
  const parent = typeof this.parent === "function" ? this.parent() : null;
  return parent?.status !== "draft" && this.classification === "council";
}, "يُرجى اختيار فئة المجلس الأعلى.");

scientificInternationalResearchSchema.pre("validate", function () {
  if (this.classification === "scopusWos") this.councilRatingBand = undefined;
});

module.exports = scientificInternationalResearchSchema;
