// أداة محايدة لحساب نافذة «آخر 5 سنوات»، تُستخدم من محرّك الدرجات المشترك
// في قطاع العلوم الإنسانية. لا تعتمد على أي جائزة أو موديل محدّد.

const RECENT_YEARS_WINDOW = 5;

const toValidDate = (value) => {
  if (value === undefined || value === null || value === "") return null;
  const date = value instanceof Date ? new Date(value.getTime()) : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

const recentWindowStart = (
  referenceDate = new Date(),
  years = RECENT_YEARS_WINDOW,
) => {
  const reference = toValidDate(referenceDate) || new Date();
  const start = new Date(reference.getTime());
  start.setFullYear(reference.getFullYear() - years);
  return start;
};

const isWithinRecentWindow = (
  value,
  referenceDate = new Date(),
  years = RECENT_YEARS_WINDOW,
) => {
  const date = toValidDate(value);
  if (!date) return false;
  const reference = toValidDate(referenceDate) || new Date();
  return date >= recentWindowStart(reference, years) && date <= reference;
};

const submissionDateOf = (application, fallback = new Date()) => {
  const history = Array.isArray(application?.statusHistory)
    ? application.statusHistory
    : [];
  const submitted = history.find(
    (item) => item?.to === "pending" && item?.changedAt,
  );
  const submittedAt = submitted ? toValidDate(submitted.changedAt) : null;
  if (submittedAt) return submittedAt;
  if (application?.status === "pending") return fallback;
  return toValidDate(application?.createdAt) || fallback;
};

module.exports = {
  RECENT_YEARS_WINDOW,
  recentWindowStart,
  isWithinRecentWindow,
  submissionDateOf,
};
