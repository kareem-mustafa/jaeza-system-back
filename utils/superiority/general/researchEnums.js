// تطبيع قيم حقول الأبحاث العلمية (القطاع العلمي): الربع ودور الباحث وسنة النشر.
// القيمة القياسية للربع q1..q4، وللدور: first_author / corresponding_author / other.

const config = require("./scoringConfig");

const QUARTILES = config.enums.quartiles;
const APPLICANT_ROLES = config.enums.applicantRoles;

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

const normalizeApplicantRole = (value) => {
  const text = clean(value);
  if (!text) return value;
  return ROLE_ALIASES.get(keyOf(text)) || text;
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

module.exports = {
  QUARTILES,
  APPLICANT_ROLES,
  normalizeApplicantRole,
  normalizeQuartile,
};
