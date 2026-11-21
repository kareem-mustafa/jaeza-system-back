// تطبيع قيم حقول الأبحاث المشتركة بين الاستمارات (العلوم الإنسانية + القطاعات التطبيقية).
// القيمة القياسية لدور الباحث هي قيم نموذج Z2: وحيد / مراسل / مشارك.
// القيم القديمة (باحث اول، باحث مراسل، غير ذلك) والإنجليزية تُترجم لنفس القيمة القياسية.

const RESEARCHER_ROLES = ["وحيد", "مراسل", "مشارك"];
const QUARTILES = ["q1", "q2", "q3", "q4"];

const clean = (value) => String(value ?? "").trim().replace(/\s+/g, " ");

// مفتاح مقارنة: بدون همزات/تشكيل، حروف صغيرة
const keyOf = (value) =>
  clean(value)
    .replace(/[أإآٱ]/g, "ا")
    .replace(/[ًٌٍَُِّْـ]/g, "")
    .replace(/[_-]+/g, " ")
    .toLowerCase();

const ROLE_ALIASES = new Map(
  [
    // وحيد
    ["وحيد", "وحيد"],
    ["single", "وحيد"],
    ["single author", "وحيد"],
    ["باحث اول", "وحيد"],
    ["باحث أول", "وحيد"],
    ["first", "وحيد"],
    ["first author", "وحيد"],
    // مراسل
    ["مراسل", "مراسل"],
    ["باحث مراسل", "مراسل"],
    ["corresponding", "مراسل"],
    ["corresponding author", "مراسل"],
    // مشارك
    ["مشارك", "مشارك"],
    ["باحث مشارك", "مشارك"],
    ["غير ذلك", "مشارك"],
    ["participant", "مشارك"],
    ["co-author", "مشارك"],
    ["coauthor", "مشارك"],
  ].map(([alias, canonical]) => [keyOf(alias), canonical]),
);

/** يُرجع القيمة القياسية لدور الباحث، أو القيمة الأصلية إن لم تكن معروفة. */
const normalizeResearcherRole = (value) => {
  const text = clean(value);
  if (!text) return value;
  return ROLE_ALIASES.get(keyOf(text)) || text;
};

/** الدور بصيغته القديمة (journalRole) — للتوافق مع القطاعات التطبيقية. */
const normalizeJournalRole = (value) => {
  const canonical = normalizeResearcherRole(value);
  if (canonical === "مراسل") return "باحث مراسل";
  if (canonical === "مشارك") return "غير ذلك";
  if (canonical === "وحيد") return "باحث اول";
  return value;
};

/** q1..q4 بأي حالة أحرف، مع دعم التسميات العربية. */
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

/** true/false من boolean أو نصوص "true/false/1/0/نعم/لا". */
const normalizeIsSpecialized = (value) => {
  if (typeof value === "boolean") return value;
  if (value === null || value === undefined) return value;
  const text = keyOf(value);
  if (!text) return value;
  if (["true", "1", "نعم", "yes"].includes(text)) return true;
  if (["false", "0", "لا", "no"].includes(text)) return false;
  return value;
};

/** نسخة مطبّعة من عنصر بحث مع الحفاظ على بقية الحقول. */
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

/** الدور الفعلي لعنصر بحث: researcherRole ثم journalRole القديم. */
const researcherRoleOf = (entry) =>
  normalizeResearcherRole(entry?.researcherRole ?? entry?.journalRole ?? "");

/** قيمة حقل مطلوب في عنصر بحث مع دعم الحقول القديمة. */
const researchFieldValue = (entry, field) => {
  if (field === "researcherRole" || field === "journalRole") {
    return researcherRoleOf(entry);
  }
  if (field === "quartile") return normalizeQuartile(entry?.quartile);
  if (field === "isSpecialized") return normalizeIsSpecialized(entry?.isSpecialized);
  return entry?.[field];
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
};
