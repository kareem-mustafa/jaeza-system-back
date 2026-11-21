// نسخة صارمة خاصة بجائزة التقديرية: كل حقول البحث الدولي مطلوبة عند الإنشاء/التعديل.
// فئة المجلس الأعلى خاصة بنوع أبحاث المجلس، لذلك لا تُشترط هنا.

const base = require("./internationalResearchEntryBase");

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
  // الربع لا يُلزم هنا: إلزامي فقط للأبحاث المفهرسة في Scopus (فرع مشروط أدناه)،
  // مطابق لمحقّق التقديم (zod) وقواعد التقديم (researchSubmitRules).
  ["researcherRole", "يُرجى اختيار دور الباحث."],
  ["isScopusIndexed", "يُرجى تحديد ما إذا كان البحث مفهرسًا في Scopus."],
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

// الربع إلزامي عند التقديم للأبحاث المفهرسة في Scopus فقط — نفس قاعدة محقق التقديم.
schema.path("quartile").required(function quartileForScopus() {
  const parent = typeof this.parent === "function" ? this.parent() : null;
  return parent?.status !== "draft" && this.isScopusIndexed === true;
}, "يُرجى اختيار الربع.");

// حقول الدور القديمة غير موجودة في التقديرية: researcherRole وحده هو المصدر.
for (const path of [
  "researcherRoles",
  "isFirstAuthor",
  "isCorrespondingAuthor",
]) {
  schema.remove(path);
}

// قراءة فقط: احتفظ بالحقول القديمة في المستندات المحمّلة حتى يُطَبّعها المحرّب
// (scoringCore) دون تعديل قاعدة البيانات. وأي حفظ جديد يمسحها قبل الحفظ.
schema.options.strict = false;
schema.pre("validate", function () {
  delete this.researcherRoles;
  delete this.isFirstAuthor;
  delete this.isCorrespondingAuthor;
});

module.exports = schema;
