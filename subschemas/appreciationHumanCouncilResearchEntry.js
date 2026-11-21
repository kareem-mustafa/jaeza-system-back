// نسخة صارمة لجائزة التقديرية فقط: كل حقول بحث المجلس الأعلى مطلوبة عند الإنشاء/التعديل.
// النسخة المشتركة (humanCouncilResearchEntry) تبقى كما هي للتشجيعية والتفوق.

const base = require("./humanCouncilResearchEntry");

const REQUIRED_FIELDS = [
  // researchAuthors قائمة اختيارية الشكل (قد تكون فارغة)؛ قاعدة المؤلف حسب الدور تُفحص عند التقديم.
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
  ["isScopusIndexed", "يُرجى تحديد ما إذا كان البحث مفهرسًا في Scopus."],
  ["councilRatingBand", "يُرجى اختيار فئة المجلس الأعلى."],
];

// المسودة لا تُطلب فيها أي بيانات: الإلزام مرتبط بحالة الطلب في الموديل الأب.
const requiredUnlessDraft = function () {
  const parent = typeof this.parent === "function" ? this.parent() : null;
  return parent?.status !== "draft";
};

const schema = base.clone();
for (const [path, message] of REQUIRED_FIELDS) {
  schema.path(path).required(requiredUnlessDraft, message);
}

module.exports = schema;
