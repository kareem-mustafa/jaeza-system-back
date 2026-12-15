const config = require("./scoring");

const QUARTILES = config.enums.quartiles;
const RESEARCHER_ROLES = config.enums.applicantRoles;
const APPLICANT_ROLES = RESEARCHER_ROLES;

const clean = (value) => String(value ?? "").trim().replace(/\s+/g, " ");

const keyOf = (value) =>
  clean(value)
    .replace(/[أإآٱ]/g, "ا")
    .replace(/[ًٌٍَُِّْـ]/g, "")
    .replace(/[_-]+/g, " ")
    .toLowerCase();

const ROLE_ALIASES = new Map(
  [
    ["sole_author", "sole_author"],
    ["sole author", "sole_author"],
    ["single", "sole_author"],
    ["single author", "sole_author"],
    ["باحث وحيد", "sole_author"],
    ["الباحث الوحيد", "sole_author"],
    ["وحيد", "sole_author"],
    ["co_author", "co_author"],
    ["co author", "co_author"],
    ["باحث مشارك", "co_author"],
    ["الباحث المشارك", "co_author"],
    ["first_author", "first_author"],
    ["first author", "first_author"],
    ["باحث اول", "first_author"],
    ["الباحث الاول", "first_author"],
    ["author", "first_author"],
    ["corresponding_author", "corresponding_author"],
    ["corresponding author", "corresponding_author"],
    ["باحث مراسل", "corresponding_author"],
    ["الباحث المراسل", "corresponding_author"],
    ["other", "other"],
    ["غير ذلك", "other"],
    ["مشارك", "other"],
  ].map(([alias, canonical]) => [keyOf(alias), canonical]),
);

const normalizeResearcherRole = (value) => {
  const text = clean(value);
  if (!text) return value;
  return ROLE_ALIASES.get(keyOf(text)) || text;
};

const normalizeApplicantRole = normalizeResearcherRole;

const QUARTILE_ALIASES = new Map(
  [
    ["q1", "q1"],
    ["q 1", "q1"],
    ["1", "q1"],
    ["الربع الاول", "q1"],
    ["q2", "q2"],
    ["q 2", "q2"],
    ["2", "q2"],
    ["الربع الثاني", "q2"],
    ["q3", "q3"],
    ["q 3", "q3"],
    ["3", "q3"],
    ["الربع الثالث", "q3"],
    ["q4", "q4"],
    ["q 4", "q4"],
    ["4", "q4"],
    ["الربع الرابع", "q4"],
  ].map(([alias, canonical]) => [keyOf(alias), canonical]),
);

const normalizeQuartile = (value) => {
  const text = clean(value);
  if (!text) return value;
  return QUARTILE_ALIASES.get(keyOf(text)) || text.toLowerCase();
};

const RESEARCH_SECTION = {
  arrayName: "researches",
  label: "الأبحاث الدولية",
  requiresProof: false,
};

const REQUIRED_RESEARCH_FIELDS = [
  ["journalTitle", "عنوان المجلة"],
  ["journalUrl", "رابط المجلة"],
  ["researchTitle", "عنوان البحث"],
  ["researchUrl", "رابط البحث"],
  ["journal_ISSN", "ISSN"],
  ["publishDate", "تاريخ النشر", "date"],
  ["pageCountFrom", "الصفحة الابتدائية"],
  ["pageCountTo", "الصفحة النهائية"],
  ["DOIFactor", "DOI"],
  ["impactFactor", "معامل التأثير", "numeric"],
  ["quartile", "الربع (Quartile)"],
  ["researcherRole", "دور الباحث"],
  ["isWosIndexed", "مصنفة في Web of Science", "boolean"],
];

const ITEM_FILE_FIELDS = ["file"];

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
      let valid;
      if (type === "numeric") {
        valid = value !== null && value !== undefined && value !== "";
      } else if (type === "boolean") {
        valid = value === true || value === false;
      } else if (type === "date") {
        valid = hasText(value) && !Number.isNaN(Date.parse(value));
      } else {
        valid = hasText(value);
      }
      requireAt(field, label, valid);
    }

    if (proofRequired) {
      requireAt("attachments.file", "ملف الإثبات", hasItemFile(entry), `${cardLabel}: ارفع ملف الإثبات (PDF أو صورة).`);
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
  QUARTILES,
  RESEARCHER_ROLES,
  APPLICANT_ROLES,
  normalizeResearcherRole,
  normalizeApplicantRole,
  normalizeQuartile,
  RESEARCH_SECTION,
  REQUIRED_RESEARCH_FIELDS,
  validateResearchSection,
  hasItemFile,
};
