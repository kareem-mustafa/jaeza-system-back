/**
 * مصدر الحقيقة الوحيد لحالات طلب النشر العلمي (ScientificPublishingApplication).
 * أي تغيير في الحالات يتم هنا فقط، وبعدها يستورد منه
 * (الموديل / الـ validators / الـ controller / الـ middleware).
 *
 * قواعد الانتقال:
 *  - الإدارة تقدر تنقل الطلب من أي حالة لأي حالة (مفيش جدول انتقالات).
 *  - الاستثناء الوحيد: ممنوع الرجوع لـ draft بعد التقديم.
 */

/* ================================================================== */
/* الحالات                                                              */
/* ================================================================== */

/* كل حالات الطلب الممكنة */
const STATUS = {
  DRAFT: "draft",
  PENDING: "pending",
  UNDER_REVIEW: "under_review",
  EVALUATED: "evaluated",
  FINISHED: "finished",
  GRIEVANCE: "grievance",
};

const APPLICATION_STATUS_VALUES = Object.values(STATUS);

/* الأسماء العربية للحالات (بتظهر في الإشعارات والرسائل) */
const STATUS_LABELS = {
  [STATUS.DRAFT]: "مسودة",
  [STATUS.PENDING]: "معلّق",
  [STATUS.UNDER_REVIEW]: "قيد المراجعة",
  [STATUS.EVALUATED]: "تم التقييم",
  [STATUS.FINISHED]: "مُنجز",
  [STATUS.GRIEVANCE]: "قيد تظلم",
};

/* ================================================================== */
/* الحدود                                                               */
/* ================================================================== */

/* أقصى عدد أبحاث في الطلب الواحد (الموديل والـ validators بيستوردوه من هنا) */
const MAX_ENTRIES = 3;

/* أقصى عدد محكّمين يتعيّنوا على الطلب في المرة الواحدة */
const MAX_JUDGES = 1;

/* أقصى عدد أبحاث في طلب القطاع العام (جائزة التفوق - العلوم) */
const MAX_GENERAL_RESEARCH_ENTRIES = 6;

/* أقصى عدد محكّمين لطلب القطاع العام */
const MAX_GENERAL_JUDGES = 3;

/* ================================================================== */
/* مجموعات الحالات                                                      */
/* ================================================================== */

/* الحالات اللي صاحب الطلب يقدر يعدّل محتواها وهو فيها */
const EDITABLE_STATUSES = [STATUS.DRAFT, STATUS.PENDING, STATUS.GRIEVANCE];

/* الحالات اللي الإدارة تقدر تنقل الطلب ليها (كل الحالات ماعدا المسودة) */
const CHANGEABLE_STATUSES = APPLICATION_STATUS_VALUES.filter(
  (s) => s !== STATUS.DRAFT,
);

/* ================================================================== */
/* حالات الجائزة (معرّفة في ملف منفصل)                                  */
/* ================================================================== */

/* حالة الجائزة المسموح فيها بالتقديم، وحالة فترة التظلم */
const {
  AWARD_OPEN_STATUS,
  AWARD_GRIEVANCE_STATUS,
} = require("./awardStatus");

/* ================================================================== */
/* دوال مساعدة                                                          */
/* ================================================================== */

/* الاسم العربي للحالة (لو مش معروفة يرجّع القيمة نفسها) */
const statusLabel = (status) => STATUS_LABELS[status] || status;

/* هل صاحب الطلب يقدر يعدّل وهو في الحالة دي؟ */
const isEditableStatus = (status) => EDITABLE_STATUSES.includes(status);

/* هل الطلب في حالة تظلم؟ */
const isGrievance = (status) => status === STATUS.GRIEVANCE;

/**
 * هل يُسمح بالدخول في تظلم من الحالة دي؟
 * مش من المسودة، ومش لو الطلب في تظلم أصلاً.
 * (الشرط الزمني بيتفحص على مستوى الجائزة)
 */
const canEnterGrievance = (status) =>
  status !== STATUS.DRAFT && status !== STATUS.GRIEVANCE;

module.exports = {
  STATUS,
  APPLICATION_STATUS_VALUES,
  STATUS_LABELS,
  EDITABLE_STATUSES,
  CHANGEABLE_STATUSES,
  MAX_ENTRIES,
  MAX_JUDGES,
  MAX_GENERAL_RESEARCH_ENTRIES,
  MAX_GENERAL_JUDGES,
  AWARD_OPEN_STATUS,
  AWARD_GRIEVANCE_STATUS,
  statusLabel,
  isEditableStatus,
  isGrievance,
  canEnterGrievance,
};