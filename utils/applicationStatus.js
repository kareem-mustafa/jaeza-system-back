/**
 * مصدر الحقيقة الوحيد لحالات الطلبات (النشر العلمي + جائزة التفوق).
 * كل موديول يأخذ قائمة الحالات المسموحة له فقط:
 *  - النشر العلمي: كل الحالات (بما فيها المنجزة والتظلم وتعديل بعد التظلم).
 *  - التفوق: لا تظلم ولا منجزة.
 * أي تغيير في الحالات يتم هنا فقط، وبعدها يستورد منه
 * (الموديل / الـ validators / الـ controller / الـ middleware).
 *
 * قواعد الانتقال:
 *  - الإدارة تقدر تنقل الطلب من أي حالة مسموحة لأي حالة مسموحة.
 *  - الاستثناء الوحيد: ممنوع الرجوع لـ draft بعد التقديم.
 */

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

/* الأسماء العربية للحالات (تظهر في الإشعارات والرسائل) */
const STATUS_LABELS = {
  [STATUS.DRAFT]: "مسودة",
  [STATUS.PENDING]: "معلّق",
  [STATUS.UNDER_REVIEW]: "قيد المراجعة",
  [STATUS.EVALUATED]: "تم التقييم",
  [STATUS.FINISHED]: "مُنجز",
  [STATUS.GRIEVANCE]: "قيد تظلم",
  [STATUS.GRIEVANCE_EDITING]: "قيد تعديل الطلب بعد التظلم",
};

/*
 * طلب النشر العلمي: كل الحالات متاحة (فيه تظلم وتعديل بعد التظلم).
 */
const SCIENTIFIC_PUBLISHING_STATUS_VALUES = APPLICATION_STATUS_VALUES;

/*
 * طلب جائزة التفوق: لا تظلم ولا منجزة — الحالات المتاحة للمتقدم والإدارة فقط.
 */
const SUPERIORITY_STATUS_VALUES = [
  STATUS.DRAFT,
  STATUS.PENDING,
  STATUS.UNDER_REVIEW,
  STATUS.EVALUATED,
];

/* أقصى عدد أبحاث في الطلب الواحد (يستورد منه الموديل والـvalidators) */
const MAX_ENTRIES = 3;

/*
 * العدد المطلوب بالتمام من المحكّمين لكل نوع طلب:
 *  - النشر العلمي: محكّم واحد ثابت.
 *  - التفوق العام: 3 محكّمين نشطين (والاستبدال مسموح).
 *
 * مصدر الحقيقة الوحيد: الواجهة الخلفية هي التي تحدد الرقم، وتقرأه الواجهة الأمامية من
 * /api/config/form-rules.
 */
const SCIENTIFIC_PUBLISHING_JUDGES_COUNT = 1;
const JUDGES_COUNT = 3;

/* عدد المحكّمين المطلوب في طلب النشر العلمي */
const MAX_JUDGES = SCIENTIFIC_PUBLISHING_JUDGES_COUNT;

/* أقصى عدد أبحاث في طلب القطاع العام (جائزة التفوق - العلوم) */
const MAX_GENERAL_RESEARCH_ENTRIES = 6;

/*
 * جائزة الجامعة التشجيعية: نفس حالات التفوق (لا تظلم ولا منجزة)،
 * لكن بحد أقصى 5 أبحاث علمية في الطلب.
 * أسماء مستقلة حتى لا يتأثر التفوق بأي تغيير مستقبلي في التشجيعية.
 */
const ENCOURAGING_STATUS_VALUES = [...SUPERIORITY_STATUS_VALUES];
const ENCOURAGING_CHANGEABLE_STATUSES = ENCOURAGING_STATUS_VALUES.filter(
  (s) => s !== STATUS.DRAFT,
);
const MAX_ENCOURAGING_RESEARCH_ENTRIES = 5;

/* أقصى عدد محكّمين لطلب القطاع العام (التفوق) — نفس العدد المطلوب */
const MAX_GENERAL_JUDGES = JUDGES_COUNT;

/*
 * الحالات التي يستطيع صاحب الطلب تعديل محتواها وهو فيها:
 *  - مسودة (قبل التقديم) ومعلّق (بعد التقديم وقبل المراجعة).
 *  - قيد تعديل الطلب بعد التظلم (النشر العلمي فقط): تفتحها الإدارة للمتقدم وقت التظلم.
 * لا تعديل أثناء "قيد تظلم" نفسها.
 */
const EDITABLE_STATUSES = [
  STATUS.DRAFT,
  STATUS.PENDING,
  STATUS.GRIEVANCE_EDITING,
];

/* الحالات التي تستطيع الإدارة نقل طلب النشر العلمي إليها (كل الحالات عدا المسودة) */
const CHANGEABLE_STATUSES = APPLICATION_STATUS_VALUES.filter(
  (s) => s !== STATUS.DRAFT,
);

/* الحالات التي تستطيع الإدارة نقل طلب التفوق إليها (بدون مسودة ولا تظلم ولا منجزة) */
const SUPERIORITY_CHANGEABLE_STATUSES = SUPERIORITY_STATUS_VALUES.filter(
  (s) => s !== STATUS.DRAFT,
);

/* حالة الجائزة المسموح فيها بالتقديم، وحالة فترة التظلم */
const {
  AWARD_OPEN_STATUS,
  AWARD_GRIEVANCE_STATUS,
} = require("./awardStatus");

/* الاسم العربي للحالة (إذا لم تكن معروفة يُعاد بإرجاع القيمة نفسها) */
const statusLabel = (status) => STATUS_LABELS[status] || status;

/* هل يستطيع صاحب الطلب التعديل وهو في هذه الحالة؟ */
const isEditableStatus = (status) => EDITABLE_STATUSES.includes(status);

/*
 * هل يستطيع المتقدم (صاحب الطلب) تعديل الطلب؟ تعتمد القاعدة على حالة الطلب وحالة الجائزة معًا:
 *  - مسودة / معلّق: يجب أن تكون الجائزة مفتوحة (open).
 *  - قيد تعديل الطلب بعد التظلم: يجب أن تكون الجائزة في فترة التظلم (grievance).
 *  - أي حالة أخرى للطلب أو للجائزة: ممنوع.
 * (الأدمن والمحكّم المعيّن لهما استثناء ويعدّلان في أي وقت.)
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
 * هل يُسمح بالدخول في تظلم من هذه الحالة؟
 * ليس من المسودة، ولا إذا كان الطلب في تظلم أصلًا.
 * (يُفحص الشرط الزمني على مستوى الجائزة)
 */
const canEnterGrievance = (status) =>
  status !== STATUS.DRAFT && status !== STATUS.GRIEVANCE;

module.exports = {
  STATUS,
  APPLICATION_STATUS_VALUES,
  SCIENTIFIC_PUBLISHING_STATUS_VALUES,
  SUPERIORITY_STATUS_VALUES,
  ENCOURAGING_STATUS_VALUES,
  STATUS_LABELS,
  EDITABLE_STATUSES,
  CHANGEABLE_STATUSES,
  SUPERIORITY_CHANGEABLE_STATUSES,
  ENCOURAGING_CHANGEABLE_STATUSES,
  MAX_ENTRIES,
  JUDGES_COUNT,
  SCIENTIFIC_PUBLISHING_JUDGES_COUNT,
  MAX_JUDGES,
  MAX_GENERAL_RESEARCH_ENTRIES,
  MAX_ENCOURAGING_RESEARCH_ENTRIES,
  MAX_GENERAL_JUDGES,
  AWARD_OPEN_STATUS,
  AWARD_GRIEVANCE_STATUS,
  statusLabel,
  isEditableStatus,
  canApplicantEdit,
  isGrievance,
  canEnterGrievance,
};