// قواعد بطاقات الأبحاث عند التقديم — القطاع العلمي.
// المسودة لا تتطلب أي حقل؛ التقديم يتطلب حقول البطاقة الظاهرة في استمارة X1.

const config = require("./scoringConfig");

const RESEARCH_SECTION = {
  arrayName: "researches",
  label: "الأبحاث الدولية",
  requiresProof: false,
};

const REQUIRED_RESEARCH_FIELDS = [
  ["title", "عنوان البحث"],
  ["journalName", "اسم المجلة"],
  ["publicationYear", "سنة النشر", "numeric"],
  ["quartile", "الربع (Quartile)"],
  ["applicantRole", "دور الباحث"],
];

const ITEM_FILE_FIELDS = ["pdf", "image"];

const hasText = (value) =>
  value !== null && value !== undefined && String(value).trim() !== "";

const hasItemFile = (entry) => {
  if (!entry || typeof entry !== "object") return false;
  const attachments = entry.attachments;
  if (attachments && typeof attachments === "object") {
    if (ITEM_FILE_FIELDS.some((field) => hasText(attachments[field]))) return true;
  }
  return ITEM_FILE_FIELDS.some((field) => hasText(entry[field]));
};

/**
 * يتحقق من بطاقات الأبحاث في وضع التقديم فقط.
 * @returns {{ errors: Array, errorsByField: Record<string,string> }}
 */
const validateResearchSection = ({
  entries,
  arrayName = RESEARCH_SECTION.arrayName,
  mode = "submit",
  requireNonEmpty = true,
  requiresProof,
} = {}) => {
  const errors = [];
  const errorsByField = {};
  if (mode === "draft") return { errors, errorsByField };

  const list = Array.isArray(entries) ? entries : [];
  const sectionLabel = RESEARCH_SECTION.label;
  const proofRequired = requiresProof === undefined ? RESEARCH_SECTION.requiresProof : requiresProof;

  if (requireNonEmpty && list.length === 0) {
    const field = arrayName;
    const message = `${sectionLabel}: يجب إضافة بحث واحد على الأقل`;
    return {
      errors: [
        {
          code: "AT_LEAST_ONE_ENTRY",
          field,
          message,
          hint: "يُرجى إضافة بحث واحد على الأقل قبل تقديم الطلب.",
        },
      ],
      errorsByField: { [field]: message },
    };
  }

  if (list.length > config.maxResearches) {
    const field = arrayName;
    const message = `يُرجى ألا يزيد عدد الأبحاث في الطلب عن ${config.maxResearches}.`;
    errorsByField[field] = message;
    errors.push({
      code: "TOO_MANY_ENTRIES",
      field,
      message,
      hint: `الحد الأقصى ${config.maxResearches} أبحاث؛ يمكن حذف بحث لإضافة آخر.`,
    });
  }

  list.forEach((entry, idx) => {
    const cardLabel = `${sectionLabel} — البحث رقم ${idx + 1}`;
    const pathFor = (field) => `${arrayName}.${idx}.${field}`;
    const missing = [];

    const requireAt = (field, label, valid, hint) => {
      if (valid) return;
      const path = pathFor(field);
      const message = `${cardLabel}: ${label} مطلوب`;
      missing.push(label);
      if (errorsByField[path]) return;
      errorsByField[path] = message;
      errors.push({
        code: "FIELD_REQUIRED",
        field: path,
        message,
        hint: hint || `${cardLabel}: أدخل ${label} ثم أعد المحاولة.`,
      });
    };

    for (const [field, label, type] of REQUIRED_RESEARCH_FIELDS) {
      const value = entry?.[field];
      const valid = type === "numeric" ? Number.isFinite(Number(value)) && Number(value) > 0 : hasText(value);
      requireAt(field, label, valid);
    }

    if (proofRequired) {
      requireAt("attachments.pdf", "ملف الإثبات", hasItemFile(entry), `${cardLabel}: ارفع ملف الإثبات (PDF).`);
    }

    if (missing.length > 0 && !errorsByField[`${arrayName}.${idx}`]) {
      const field = `${arrayName}.${idx}`;
      const message = `${cardLabel}: الحقول التالية ناقصة — ${missing.join("، ")}`;
      errorsByField[field] = message;
      errors.push({
        code: "ENTRY_INCOMPLETE",
        field,
        message,
        hint: "يُرجى مراجعة الحقول المعلّمة بالأحمر في هذا البحث.",
      });
    }
  });

  return { errors, errorsByField };
};

module.exports = {
  RESEARCH_SECTION,
  REQUIRED_RESEARCH_FIELDS,
  validateResearchSection,
  hasItemFile,
};
