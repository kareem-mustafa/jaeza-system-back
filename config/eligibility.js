// إعدادات مشترك: RESTRICTION_YEARS، ELIGIBILITY_TIME_ZONE، BOOKING_TTL_SECONDS، DRAFT_STATUS، SUBMISSION_STATUS، SUBMITTING_STATUSES، COUNTED_APPLICATION_STATUSES، WITHDRAWAL_STATUSES.
const toPositiveInt = (value, fallback) => {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? Math.floor(number) : fallback;
};

const parseStatusList = (value, fallback) => {
  if (typeof value !== "string" || value.trim() === "") return fallback;
  const list = value
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
  return list.length > 0 ? list : fallback;
};

 
// سنوات المنع لكل جائزة فرعية (prize + sector) على حدة، من آخر مشاركة فيها.
const RESTRICTION_YEARS = toPositiveInt(process.env.AWARD_RESTRICTION_YEARS, 5);

 
const ELIGIBILITY_TIME_ZONE = process.env.AWARD_ELIGIBILITY_TIME_ZONE || "Africa/Cairo";

const DRAFT_STATUS = "draft";
const SUBMISSION_STATUS = "pending";

 
const COUNTED_APPLICATION_STATUSES = parseStatusList(
  process.env.AWARD_COUNTED_APPLICATION_STATUSES,
  ["pending", "under_review", "evaluated"],
);

 
const WITHDRAWAL_STATUSES = parseStatusList(process.env.AWARD_WITHDRAWAL_STATUSES, []);

 
const BOOKING_TTL_SECONDS = toPositiveInt(
  process.env.AWARD_ELIGIBILITY_BOOKING_TTL_SECONDS,
  300,
);

 
const SUBMITTING_STATUSES = [SUBMISSION_STATUS];

const isCountedStatus = (status) =>
  COUNTED_APPLICATION_STATUSES.includes(status) &&
  !WITHDRAWAL_STATUSES.includes(status);

module.exports = {
  RESTRICTION_YEARS,
  ELIGIBILITY_TIME_ZONE,
  BOOKING_TTL_SECONDS,
  DRAFT_STATUS,
  SUBMISSION_STATUS,
  SUBMITTING_STATUSES,
  COUNTED_APPLICATION_STATUSES,
  WITHDRAWAL_STATUSES,
  isCountedStatus,
};
