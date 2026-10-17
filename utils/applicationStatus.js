/**
 * مصدر الحقيقة الوحيد لحالات الطلبات (النشر العلمي + جائزة التفوق).
 * كل موديول بياخد قائمة الحالات المسموحة ليه بس:
 *  - النشر العلمي: كل الحالات (بما فيها المنجزة والتظلم وتعديل بعد التظلم).
 *  - التفوق: مفيش تظلم ولا منجزة.
 * أي تغيير في الحالات يتم هنا فقط، وبعدها يستورد منه
 * (الموديل / الـ validators / الـ controller / الـ middleware).
 *
 * قواعد الانتقال:
 *  - الإدارة تقدر تنقل الطلب من أي حالة مسموحة لأي حالة مسموحة.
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
  GRIEVANCE_EDITING: "grievance_editing",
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
  [STATUS.GRIEVANCE_EDITING]: "قيد تعديل الطلب بعد التظلم",
};

/* ================================================================== */
/* حالات خاصة بكل موديول                                                */
/* ================================================================== */

/*
 * طلب النشر العلمي: كل الحالات متاحة (فيه تظلم وتعديل بعد التظلم).
 */
const SCIENTIFIC_PUBLISHING_STATUS_VALUES = APPLICATION_STATUS_VALUES;

/*
 * طلب جائزة التفوق: مفيش تظلم ولا منجزة — الحالات المتاحة للمتقدم والإدارة بس.
 */
const SUPERIORITY_STATUS_VALUES = [
  STATUS.DRAFT,
  STATUS.PENDING,
  STATUS.UNDER_REVIEW,
  STATUS.EVALUATED,
];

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

/*
 * أقصى عدد محكّمين لطلب القطاع العام بعد استبدال أحدهم.
 * الأصل 3، لكن لو الـ supervisor استبدل تقييم أحد المحكّمين بيتسمح بعدد أكبر (حد أمان أعلى).
 */
const MAX_GENERAL_JUDGES_AFTER_REPLACE = 6;

/* ================================================================== */
/* مجموعات الحالات                                                      */
/* ================================================================== */

/*
 * الحالات اللي صاحب الطلب يقدر يعدّل محتواها وهو فيها:
 *  - مسودة (قبل التقديم) ومعلّق (بعد التقديم وقبل المراجعة).
 *  - قيد تعديل الطلب بعد التظلم (النشر العلمي بس): بتفتحها الإدارة للمتقدم وقت التظلم.
 * مفيش تعديل أثناء "قيد تظلم" نفسها.
 */
const EDITABLE_STATUSES = [
  STATUS.DRAFT,
  STATUS.PENDING,
  STATUS.GRIEVANCE_EDITING,
];

/* الحالات اللي الإدارة تقدر تنقل طلب النشر العلمي ليها (كل الحالات ماعدا المسودة) */
const CHANGEABLE_STATUSES = APPLICATION_STATUS_VALUES.filter(
  (s) => s !== STATUS.DRAFT,
);

/* الحالات اللي الإدارة تقدر تنقل طلب التفوق ليها (بدون مسودة ولا تظلم ولا منجزة) */
const SUPERIORITY_CHANGEABLE_STATUSES = SUPERIORITY_STATUS_VALUES.filter(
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

/*
 * هل المتقدم (صاحب الطلب) يقدر يعدّل الطلب؟ القاعدة بتعتمد على حالة الطلب وحالة الجائزة معًا:
 *  - مسودة / معلّق: الجائزة لازم تكون مفتوحة (open).
 *  - قيد تعديل الطلب بعد التظلم: الجائزة لازم تكون في فترة التظلم (grievance).
 *  - أي حالة تانية للطلب أو للجائزة: ممنوع.
 * (الأدمن والمحكّم المعيّن ليهم استثناء وبيعدّلوا في أي وقت.)
 */
const canApplicantEdit = (applicationStatus, awardStatus) => {
  if (applicationStatus === STATUS.GRIEVANCE_EDITING) {
    return awardStatus === AWARD_GRIEVANCE_STATUS;
  }
  if (EDITABLE_STATUSES.includes(applicationStatus)) {
    return awardStatus === AWARD_OPEN_STATUS;
  }
  return false;
};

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
  SCIENTIFIC_PUBLISHING_STATUS_VALUES,
  SUPERIORITY_STATUS_VALUES,
  STATUS_LABELS,
  EDITABLE_STATUSES,
  CHANGEABLE_STATUSES,
  SUPERIORITY_CHANGEABLE_STATUSES,
  MAX_ENTRIES,
  MAX_JUDGES,
  MAX_GENERAL_RESEARCH_ENTRIES,
  MAX_GENERAL_JUDGES,
  MAX_GENERAL_JUDGES_AFTER_REPLACE,
  AWARD_OPEN_STATUS,
  AWARD_GRIEVANCE_STATUS,
  statusLabel,
  isEditableStatus,
  canApplicantEdit,
  isGrievance,
  canEnterGrievance,
};