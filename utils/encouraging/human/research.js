// أدوات الجائزة التشجيعية للقطاع الإنساني: RESEARCHER_ROLES، QUARTILES، normalizeResearcherRole، normalizeJournalRole، normalizeQuartile، normalizeIsSpecialized، normalizeResearchEntry، normalizeResearchEntries، researcherRoleOf، researchFieldValue، RESEARCH_SECTIONS، REQUIRED_RESEARCH_FIELDS، STRICT_RESEARCH_FIELDS، validateResearchSection، hasItemFile.
const RESEARCHER_ROLES = ["وحيد", "مراسل", "مشارك"];
const QUARTILES = ["q1", "q2", "q3", "q4"];

const clean = (value) => String(value ?? "").trim().replace(/\s+/g, " ");


const keyOf = (value) =>
  clean(value)
    .replace(/[أإآٱ]/g, "ا")
    .replace(/[ًٌٍَُِّْـ]/g, "")
    .replace(/[_-]+/g, " ")
    .toLowerCase();

const ROLE_ALIASES = new Map(
  [
    
    ["وحيد", "وحيد"],
    ["single", "وحيد"],
    ["single author", "وحيد"],
    ["باحث اول", "وحيد"],
    ["باحث أول", "وحيد"],
    ["first", "وحيد"],
    ["first author", "وحيد"],
    
    ["مراسل", "مراسل"],
    ["باحث مراسل", "مراسل"],
    ["corresponding", "مراسل"],
    ["corresponding author", "مراسل"],
    
    ["مشارك", "مشارك"],
    ["باحث مشارك", "مشارك"],
    ["غير ذلك", "مشارك"],
    ["participant", "مشارك"],
    ["co-author", "مشارك"],
    ["coauthor", "مشارك"],
  ].map(([alias, canonical]) => [keyOf(alias), canonical]),
);

 
const normalizeResearcherRole = (value) => {
  const text = clean(value);
  if (!text) return value;
  return ROLE_ALIASES.get(keyOf(text)) || text;
};

 
const normalizeJournalRole = (value) => {
  const canonical = normalizeResearcherRole(value);
  if (canonical === "مراسل") return "باحث مراسل";
  if (canonical === "مشارك") return "غير ذلك";
  if (canonical === "وحيد") return "باحث اول";
  return value;
};

 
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

 
const normalizeIsSpecialized = (value) => {
  if (typeof value === "boolean") return value;
  if (value === null || value === undefined) return value;
  const text = keyOf(value);
  if (!text) return value;
  if (["true", "1", "نعم", "yes"].includes(text)) return true;
  if (["false", "0", "لا", "no"].includes(text)) return false;
  return value;
};

 
const normalizeResearchEntry = (entry) => {
  if (!entry || typeof entry !== "object") return entry;
  const out = { ...entry };

  if (out.researcherRole !== undefined || out.journalRole !== undefined) {
    out.researcherRole = normalizeResearcherRole(
      out.researcherRole ?? out.journalRole,
    );
  }
  if (out.journalRole !== undefined) {
    out.journalRole = normalizeResearcherRole(out.journalRole);
  }
  if (out.quartile !== undefined) {
    out.quartile = normalizeQuartile(out.quartile);
  }
  if (out.isSpecialized !== undefined) {
    out.isSpecialized = normalizeIsSpecialized(out.isSpecialized);
  }
  if (Array.isArray(out.researcherRoles)) {
    out.researcherRoles = out.researcherRoles.map(normalizeResearcherRole);
  }
  return out;
};

const normalizeResearchEntries = (entries) =>
  Array.isArray(entries) ? entries.map(normalizeResearchEntry) : entries;

 
const researcherRoleOf = (entry) =>
  normalizeResearcherRole(entry?.researcherRole ?? entry?.journalRole ?? "");

 
const researchFieldValue = (entry, field) => {
  if (field === "researcherRole" || field === "journalRole") {
    return researcherRoleOf(entry);
  }
  if (field === "quartile") return normalizeQuartile(entry?.quartile);
  if (field === "isSpecialized") return normalizeIsSpecialized(entry?.isSpecialized);
  return entry?.[field];
};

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
  scientificInternationalResearch: {
    label: "الأبحاث الدولية (التقييم العلمي)",
    requiresRole: true,
    requiresQuartile: false,
    ratingField: "councilRatingBand",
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

 
const STRICT_RESEARCH_FIELDS = {
  councilApprovedResearch: [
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
    ["councilRatingBand", "تقدير المجلس"],
  ],
  internationalResearchEvaluation: [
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
    ["isScopusIndexed", "مفهرسة Scopus/WOS", "boolean"],
  ],
  scientificInternationalResearch: [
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
    ["isScopusIndexed", "مفهرسة Scopus/WOS", "boolean"],
    ["classification", "تصنيف البحث"],
    ["councilRatingBand", "فئة المجلس الأعلى"],
  ],
};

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

const sectionConfig = (arrayName) =>
  RESEARCH_SECTIONS[arrayName] || {
    label: "الأبحاث",
    requiresRole: true,
    requiresQuartile: false,
    ratingField: null,
    requiresProof: false,
  };

 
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
      
      if (field === "quartile" && entry?.isScopusIndexed !== true) continue;
      if (
        field === "quartile" &&
        arrayName === "scientificInternationalResearch" &&
        entry?.classification !== "scopusWos"
      ) continue;
      if (
        field === "councilRatingBand" &&
        arrayName === "scientificInternationalResearch" &&
        entry?.classification !== "council"
      ) continue;
      let valid;
      if (type === "numeric") {
        valid = value !== null && value !== undefined && value !== "";
      } else if (type === "array") {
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
      if (arrayName !== "scientificInternationalResearch" || entry?.classification === "scopusWos") {
        requireAt("quartile", "الربع (Quartile)", hasText(entry?.quartile));
      }
      if (arrayName === "scientificInternationalResearch") {
        requireAt("classification", "تصنيف البحث", hasText(entry?.classification));
      }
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

    const from = String(entry?.pageCountFrom ?? "").trim();
    const to = String(entry?.pageCountTo ?? "").trim();
    if (from && to && Number.isFinite(Number(from)) && Number.isFinite(Number(to)) && Number(from) > Number(to)) {
      const path = pathFor("pageCountTo");
      const message = `${cardLabel}: رقم الصفحة الابتدائية يجب أن يكون أصغر من أو يساوي رقم الصفحة النهائية`;
      errorsByField[path] = message;
      errors.push({ code: "INVALID_PAGE_RANGE", field: path, message, hint: message });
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
  RESEARCHER_ROLES,
  QUARTILES,
  normalizeResearcherRole,
  normalizeJournalRole,
  normalizeQuartile,
  normalizeIsSpecialized,
  normalizeResearchEntry,
  normalizeResearchEntries,
  researcherRoleOf,
  researchFieldValue,
  RESEARCH_SECTIONS,
  REQUIRED_RESEARCH_FIELDS,
  STRICT_RESEARCH_FIELDS,
  validateResearchSection,
  hasItemFile,
};
