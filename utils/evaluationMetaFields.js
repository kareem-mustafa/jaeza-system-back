// حقول التقييم الوصفية المشتركة بين الجوائز الست (بيانات المحكّم + ملاحظات البنود +
// ملاحظات الأبحاث). تُنظّف قبل الحفظ ولا تؤثر على أي إجماليات محسوبة.

const { Types } = require("mongoose");

const text = (value, max) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";

// بيانات المحكّم في تذييل الاستمارة (نصوص فقط)
const sanitizeReviewer = (input) => {
  if (!input || typeof input !== "object" || Array.isArray(input)) return undefined;
  const reviewer = {
    name: text(input.name, 500),
    nationalId: text(input.nationalId, 500),
    mobile: text(input.mobile, 500),
    specialization: text(input.specialization, 500),
    signature: text(input.signature, 500),
  };
  return reviewer;
};

// ملاحظات البنود: مفتاح البند → نص الملاحظة (نصوص غير فارغة فقط)
const sanitizeEvaluationNotes = (input) => {
  if (!input || typeof input !== "object" || Array.isArray(input)) return undefined;
  const notes = {};
  for (const [key, value] of Object.entries(input)) {
    const note = text(value, 1000);
    if (note) notes[String(key).slice(0, 200)] = note;
  }
  return Object.keys(notes).length > 0 ? notes : undefined;
};

// ملاحظة المحكّم لكل بحث: يحتفظ بالصفوف ذات معرّف بحث صالح فقط
const sanitizeResearchScoreNotes = (rows) => {
  if (!Array.isArray(rows) || rows.length === 0) return undefined;
  const cleaned = rows
    .slice(0, 50)
    .map((row) => ({
      researchId: Types.ObjectId.isValid(row?.researchId)
        ? row.researchId
        : undefined,
      note: text(row?.note, 1000),
    }))
    .filter((row) => row.researchId && row.note);
  return cleaned.length ? cleaned : undefined;
};

module.exports = {
  sanitizeReviewer,
  sanitizeEvaluationNotes,
  sanitizeResearchScoreNotes,
};
