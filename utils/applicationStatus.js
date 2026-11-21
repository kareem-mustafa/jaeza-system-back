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
 * جوائز العلوم الإنسانية (التقديرية + التشجيعية): نفس حالات التفوق
 *  (لا تظلم ولا منجزة).
 *  ملاحظة: حد عدد الأبحاث يختلف بحسب الجائزة/القطاع؛ يُعرَّف لكل مسار على حدة.
 * الاسم العام حتى لا تستهلك جائزة اسم جائزة أخرى (أسماء ENCOURAGING_* بقيت للتوافق).
 */
const ENCOURAGING_STATUS_VALUES = [...SUPERIORITY_STATUS_VALUES];
const ENCOURAGING_CHANGEABLE_STATUSES = ENCOURAGING_STATUS_VALUES.filter(
  (s) => s !== STATUS.DRAFT,
);
const MAX_ENCOURAGING_RESEARCH_ENTRIES = 5;
const HUMAN_AWARD_STATUS_VALUES = ENCOURAGING_STATUS_VALUES;
const HUMAN_AWARD_CHANGEABLE_STATUSES = ENCOURAGING_CHANGEABLE_STATUSES;
/* تقديرية العلوم الإنسانية: لا يوجد حد أقصى لعدد الأبحاث. */
const MAX_HUMAN_RESEARCH_ENTRIES = null;

/*
 * التقديرية (العلوم الإنسانية): الحالات المسموحة لكل دور. المصدر هو enum الموديل نفسه.
 *  - المتقدّم: مسودة/معلّق فقط (لا يملك حالات المراجعة).
 *  - المحكّم: «قيد المراجعة» و«معلّق» فقط؛ «تم التقييم» للأدمن وحده (انظر PATCH /:id/status).
 *  - الأدمن/المشرف: كل حالات الجائزة.
 */
const HUMAN_APPLICANT_STATUS_VALUES = [STATUS.DRAFT, STATUS.PENDING];
const HUMAN_JUDGE_STATUS_VALUES = HUMAN_AWARD_CHANGEABLE_STATUSES.filter(
  (value) => value !== STATUS.EVALUATED,
);
const HUMAN_ADMIN_STATUS_VALUES = [...HUMAN_AWARD_STATUS_VALUES];

/* الانتقالات المسموحة (من → إلى) حسب الدور — نفس ما تلتزم به مسارات الحالة الحالية. */
const HUMAN_STATUS_TRANSITIONS = {
  applicant: { [STATUS.DRAFT]: [STATUS.PENDING] },
  judge: {
    [STATUS.PENDING]: [STATUS.UNDER_REVIEW],
    [STATUS.UNDER_REVIEW]: [STATUS.PENDING],
  },
  admin: Object.fromEntries(
    HUMAN_AWARD_STATUS_VALUES.map((from) => [
      from,
      HUMAN_ADMIN_STATUS_VALUES.filter((to) => to !== STATUS.DRAFT),
    ]),
  ),
};

/* أدوار الإدارة tut تُعامل كأدمن، وأي دور غير معروف يُعامل كمتقدّم (أقل صلاحية). */
const humanStatusRoleOf = (role) => {
  if (role === "admin" || role === "supervisor") return "admin";
  if (role === "judge" || role === "reviewer") return "judge";
  return "applicant";
};

const humanStatusValuesForRole = (role) => {
  const key = humanStatusRoleOf(role);
  if (key === "admin") return HUMAN_ADMIN_STATUS_VALUES;
  if (key === "judge") return HUMAN_JUDGE_STATUS_VALUES;
  return HUMAN_APPLICANT_STATUS_VALUES;
};

const canTransitionHumanStatus = (role, from, to) => {
  if (from === to) return true;
  const allowed = HUMAN_STATUS_TRANSITIONS[humanStatusRoleOf(role)]?.[from] || [];
  return allowed.includes(to);
};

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
  HUMAN_AWARD_STATUS_VALUES,
  HUMAN_AWARD_CHANGEABLE_STATUSES,
  HUMAN_APPLICANT_STATUS_VALUES,
  HUMAN_JUDGE_STATUS_VALUES,
  HUMAN_ADMIN_STATUS_VALUES,
  humanStatusRoleOf,
  humanStatusValuesForRole,
  canTransitionHumanStatus,
  MAX_HUMAN_RESEARCH_ENTRIES,
  MAX_GENERAL_JUDGES,
  AWARD_OPEN_STATUS,
  AWARD_GRIEVANCE_STATUS,
  statusLabel,
  isEditableStatus,
  canApplicantEdit,
  isGrievance,
  canEnterGrievance,
};