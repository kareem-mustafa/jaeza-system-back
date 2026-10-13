// مصدر الحقيقة الوحيد لحالات الجائزة وثوابتها (الموديل والكنترولر وحالات الطلب بيستوردوا منه).

/* ================================================================== */
/* الحالات                                                              */
/* ================================================================== */

/* كل حالات الجائزة الممكنة */
const AWARD_STATUS = {
  DRAFT: "draft",
  OPEN: "open",
  CLOSED: "closed",
  GRIEVANCE: "grievance",
  FINISHED: "finished",
};

const AWARD_STATUS_VALUES = Object.values(AWARD_STATUS);

/* الأسماء العربية للحالات (بتظهر في الرسائل والإشعارات) */
const AWARD_STATUS_LABELS = {
  [AWARD_STATUS.DRAFT]: "مسودة",
  [AWARD_STATUS.OPEN]: "مفتوحة",
  [AWARD_STATUS.CLOSED]: "مغلقة",
  [AWARD_STATUS.GRIEVANCE]: "قيد تظلم",
  [AWARD_STATUS.FINISHED]: "مُنجزة",
};

/* ================================================================== */
/* حالات لها معنى في التقديم                                            */
/* ================================================================== */

/* الحالة الوحيدة اللي بيتقبل فيها تقديم طلب جديد */
const AWARD_OPEN_STATUS = AWARD_STATUS.OPEN;

/* الحالة اللي بيتقبل فيها تقديم تظلم */
const AWARD_GRIEVANCE_STATUS = AWARD_STATUS.GRIEVANCE;

/* ================================================================== */
/* ثوابت أخرى                                                           */
/* ================================================================== */

/* عنوان نوع جائزة النشر العلمي (النوع ده من غير فئة). الموديل والكنترولر بيستخدموه */
const SCIENTIFIC_PUBLISHING_TITLE = "جائزة مساهمة تكليف النشر العلمى";

/* ================================================================== */
/* دوال مساعدة                                                          */
/* ================================================================== */

/* هل الجائزة مفتوحة للتقديم؟ */
const isAwardOpen = (award) => award?.status === AWARD_OPEN_STATUS;

/* هل الجائزة في فترة التظلم؟ */
const isInGrievancePeriod = (award) =>
  award?.status === AWARD_GRIEVANCE_STATUS;

module.exports = {
  AWARD_STATUS,
  AWARD_STATUS_VALUES,
  AWARD_STATUS_LABELS,
  AWARD_OPEN_STATUS,
  AWARD_GRIEVANCE_STATUS,
  SCIENTIFIC_PUBLISHING_TITLE,
  isAwardOpen,
  isInGrievancePeriod,
};