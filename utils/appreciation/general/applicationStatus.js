/**
 * مصدر الحالة الوحيد لجائزة التقديرية — القطاع العلمي (العلوم والبحث العلمي التطبيقى).
 * نسخة الجائزة الخاصة (لا تعتمد على أي جائزة أخرى).
 */

const {
  AWARD_OPEN_STATUS,
  AWARD_GRIEVANCE_STATUS,
} = require("./awardStatus");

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

/* العدد المطلوب بالتمام من المحكّمين لكل طلب */
const JUDGES_COUNT = 3;

/*
 * حالات الجائزة: لا تظلم ولا منجزة.
 * لا حد أقصى لعدد العناصر.
 */
const GENERAL_AWARD_STATUS_VALUES = [STATUS.DRAFT, STATUS.PENDING, STATUS.UNDER_REVIEW, STATUS.EVALUATED];
const GENERAL_AWARD_CHANGEABLE_STATUSES = GENERAL_AWARD_STATUS_VALUES.filter((s) => s !== STATUS.DRAFT);
const MAX_GENERAL_RESEARCH_ENTRIES = null;

/*
 * الحالات المسموحة لكل دور:
 *  - المتقدّم: مسودة/معلّق فقط.
 *  - المحكّم: «قيد المراجعة» و«معلّق» فقط؛ «تم التقييم» للأدمن وحده.
 *  - الأدمن/المشرف: كل حالات الجائزة.
 */
const GENERAL_APPLICANT_STATUS_VALUES = [STATUS.DRAFT, STATUS.PENDING];
const GENERAL_JUDGE_STATUS_VALUES = GENERAL_AWARD_CHANGEABLE_STATUSES.filter(
  (value) => value !== STATUS.EVALUATED,
);
const GENERAL_ADMIN_STATUS_VALUES = [...GENERAL_AWARD_STATUS_VALUES];

/* الانتقالات المسموحة (من → إلى) حسب الدور */
const GENERAL_STATUS_TRANSITIONS = {
  applicant: { [STATUS.DRAFT]: [STATUS.PENDING] },
  judge: {
    [STATUS.PENDING]: [STATUS.UNDER_REVIEW],
    [STATUS.UNDER_REVIEW]: [STATUS.PENDING],
  },
  admin: Object.fromEntries(
    GENERAL_AWARD_STATUS_VALUES.map((from) => [
      from,
      GENERAL_ADMIN_STATUS_VALUES.filter((to) => to !== STATUS.DRAFT),
    ]),
  ),
};

/* أدوار الإدارة تُعامل كأدمن، وأي دور غير معروف يُعامل كمتقدّم (أقل صلاحية). */
const generalStatusRoleOf = (role) => {
  if (role === "admin" || role === "supervisor") return "admin";
  if (role === "judge" || role === "reviewer") return "judge";
  return "applicant";
};

const generalStatusValuesForRole = (role) => {
  const key = generalStatusRoleOf(role);
  if (key === "admin") return GENERAL_ADMIN_STATUS_VALUES;
  if (key === "judge") return GENERAL_JUDGE_STATUS_VALUES;
  return GENERAL_APPLICANT_STATUS_VALUES;
};

const canTransitionHumanStatus = (role, from, to) => {
  if (from === to) return true;
  const allowed = GENERAL_STATUS_TRANSITIONS[generalStatusRoleOf(role)]?.[from] || [];
  return allowed.includes(to);
};

/*
 * الحالات التي يستطيع صاحب الطلب تعديل محتواها فيها:
 *  - مسودة (قبل التقديم) ومعلّق (بعد التقديم وقبل المراجعة).
 *  - قيد تعديل الطلب بعد التظلم (غير مستخدمة في هذه الجائزة).
 */
const EDITABLE_STATUSES = [
  STATUS.DRAFT,
  STATUS.PENDING,
  STATUS.GRIEVANCE_EDITING,
];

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
 */
const canEnterGrievance = (status) =>
  status !== STATUS.DRAFT && status !== STATUS.GRIEVANCE;

module.exports = {
  STATUS,
  APPLICATION_STATUS_VALUES,
  STATUS_LABELS,
  EDITABLE_STATUSES,
  JUDGES_COUNT,
  GENERAL_AWARD_STATUS_VALUES,
  GENERAL_AWARD_CHANGEABLE_STATUSES,
  GENERAL_APPLICANT_STATUS_VALUES,
  GENERAL_JUDGE_STATUS_VALUES,
  GENERAL_ADMIN_STATUS_VALUES,
  generalStatusRoleOf,
  generalStatusValuesForRole,
  canTransitionHumanStatus,
  // الاسم الذي يستورده validators/controller لهذه الجائزة (نفس الدالة، بدون تغيير المنطق).
  canTransitionGeneralStatus: canTransitionHumanStatus,
  MAX_GENERAL_RESEARCH_ENTRIES,
  AWARD_OPEN_STATUS,
  AWARD_GRIEVANCE_STATUS,
  statusLabel,
  isEditableStatus,
  canApplicantEdit,
  isGrievance,
  canEnterGrievance,
};
