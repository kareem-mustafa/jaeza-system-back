/**
 * قواعد الأبحاث المطلوبة عند التقديم — مصدر واحد لكل الجوائز.
 * المسودة لا تتطلب أي حقل؛ التقديم يتطلب كل الحقول الظاهرة في بطاقة البحث.
 */
const { normalizeResearcherRole } = require("./researchEnums");

const RESEARCH_SECTIONS = {
  councilApprovedResearch: {
    label: "أبحاث المجلس الأعلى للجامعات",
    requiresRole: false,
    requiresQuartile: false,
    ratingField: "councilRatingBand",
    requiresProof: false,
  },
  internationalResearchEvaluation: {
    label: "الأبحاث الدولية",
    requiresRole: true,
    requiresQuartile: true,
    ratingField: null,
    requiresProof: false,
  },
};

const REQUIRED_RESEARCH_FIELDS = [
  ["researchTitle", "عنوان البحث"],
  ["researchUrl", "رابط البحث"],
  ["journalTitle", "عنوان المجلة"],
  ["journalUrl", "رابط المجلة"],
  ["journal_ISSN", "ISSN"],
  ["impactFactor", "معامل التأثير", "numeric"],
  ["pageCountFrom", "الصفحة الابتدائية"],
  ["pageCountTo", "الصفحة النهائية"],
  ["DOIFactor", "DOI"],
  ["publishDate", "تاريخ النشر"],
];

/* صارم عند التقديم: كل حقول بطاقة البحث إلزامية. الحقول الخاصة بكل نوع تُراجَع داخل فرعها فقط. */
const STRICT_RESEARCH_FIELDS = {
  councilApprovedResearch: [
    ["researchAuthors", "قائمة المؤلفين", "array"],
    ["journalTitle", "عنوان المجلة"],
    ["journalUrl", "رابط المجلة"],
    ["researchTitle", "عنوان البحث"],
    ["researchUrl", "رابط البحث"],
    ["journal_ISSN", "ISSN"],
    ["impactFactor", "معامل التأثير", "numeric"],
    ["pageCountFrom", "الصفحة الابتدائية"],
    ["pageCountTo", "الصفحة النهائية"],
    ["DOIFactor", "DOI"],
    ["publishDate", "تاريخ النشر", "date"],
    ["isSpecialized", "متخصصة", "boolean"],
    ["isScopusIndexed", "مفهرسة Scopus", "boolean"],
    ["councilRatingBand", "تقدير المجلس"],
  ],
  internationalResearchEvaluation: [
    ["researchAuthors", "قائمة المؤلفين", "array"],
    ["journalTitle", "عنوان المجلة"],
    ["journalUrl", "رابط المجلة"],
    ["researchTitle", "عنوان البحث"],
    ["researchUrl", "رابط البحث"],
    ["journal_ISSN", "ISSN"],
    ["impactFactor", "معامل التأثير", "numeric"],
    ["pageCountFrom", "الصفحة الابتدائية"],
    ["pageCountTo", "الصفحة النهائية"],
    ["DOIFactor", "DOI"],
    ["publishDate", "تاريخ النشر", "date"],
    ["isSpecialized", "متخصصة", "boolean"],
    ["quartile", "الربع (Quartile)"],
    ["researcherRole", "دور الباحث"],
    ["isScopusIndexed", "مفهرسة Scopus", "boolean"],
  ],
};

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

const sectionConfig = (arrayName) =>
  RESEARCH_SECTIONS[arrayName] || {
    label: "الأبحاث",
    requiresRole: true,
    requiresQuartile: false,
    ratingField: null,
    requiresProof: false,
  };

/**
 * يتحقق من بطاقات البحث في وضع التقديم فقط.
 * @returns {{ errors: Array, errorsByField: Record<string,string> }}
 */
const validateResearchSection = ({
  entries,
  arrayName = "internationalResearchEvaluation",
  mode = "submit",
  requireNonEmpty = true,
  requiresProof,
  strictResearchFields = false,
} = {}) => {
  const errors = [];
  const errorsByField = {};
  if (mode === "draft") return { errors, errorsByField };

  const list = Array.isArray(entries) ? entries : [];
  const section = sectionConfig(arrayName);
  const strictFields = strictResearchFields
    ? STRICT_RESEARCH_FIELDS[arrayName] || STRICT_RESEARCH_FIELDS.internationalResearchEvaluation
    : null;
  const requiredFields = strictFields || REQUIRED_RESEARCH_FIELDS;
  const sectionLabel = section.label;
  const proofRequired = requiresProof === undefined ? section.requiresProof : requiresProof;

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

    for (const [field, label, type] of requiredFields) {
      const value = entry?.[field];
      // الربع إلزامي فقط للأبحاث المفهرسة في Scopus — نفس قاعدة محقق التقديم (zod).
      if (field === "quartile" && entry?.isScopusIndexed !== true) continue;
      let valid;
      if (type === "numeric") {
        valid = value !== null && value !== undefined && value !== "";
      } else if (type === "array") {
        // القائمة مطلوبة كشكل فقط؛ قد تكون فارغة، وعدد المؤلفين يُفحص حسب الدور أدناه.
        valid = Array.isArray(value);
      } else if (type === "date") {
        valid = hasText(value) && !Number.isNaN(Date.parse(value));
      } else {
        valid = hasText(value);
      }
      requireAt(field, label, valid);
    }

    if (!strictFields && section.requiresRole) {
      requireAt("researcherRole", "دور الباحث", !!normalizeResearcherRole(entry?.researcherRole ?? entry?.journalRole));
      requireAt("quartile", "الربع (Quartile)", hasText(entry?.quartile));
    }

    if (!strictFields && section.ratingField) {
      requireAt(section.ratingField, "تقدير المجلس", hasText(entry?.[section.ratingField]));
    }

    if (entry?.wosClassification?.active) {
      requireAt(
        "wosClassification.wosQuartile",
        "تصنيف WOS",
        hasText(entry.wosClassification.wosQuartile),
      );
    }

    if (entry?.scopusClassification?.active) {
      requireAt(
        "scopusClassification.scopusQuartile",
        "تصنيف Scopus",
        hasText(entry.scopusClassification.scopusQuartile),
      );
    }

    if (section.requiresRole) {
      const role = normalizeResearcherRole(entry?.researcherRole ?? entry?.journalRole);
      const hasAuthors = Array.isArray(entry?.researchAuthors) && entry.researchAuthors.length > 0;
      if (role && role !== "وحيد") {
        requireAt("researchAuthors", "مؤلف واحد على الأقل", hasAuthors);
      }
    }

    const from = String(entry?.pageCountFrom ?? "").trim();
    const to = String(entry?.pageCountTo ?? "").trim();
    if (from && to && Number.isFinite(Number(from)) && Number.isFinite(Number(to)) && Number(from) > Number(to)) {
      const path = pathFor("pageCountTo");
      const message = `${cardLabel}: رقم الصفحة الابتدائية يجب أن يكون أصغر من أو يساوي رقم الصفحة النهائية`;
      errorsByField[path] = message;
      errors.push({ code: "INVALID_PAGE_RANGE", field: path, message, hint: message });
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
  RESEARCH_SECTIONS,
  REQUIRED_RESEARCH_FIELDS,
  STRICT_RESEARCH_FIELDS,
  validateResearchSection,
  hasItemFile,
};
