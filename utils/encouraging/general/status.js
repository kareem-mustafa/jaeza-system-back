// أدوات الجائزة التشجيعية للقطاع العام: STATUS، APPLICATION_STATUS_VALUES، STATUS_LABELS، EDITABLE_STATUSES، JUDGES_COUNT، GENERAL_AWARD_STATUS_VALUES، GENERAL_AWARD_CHANGEABLE_STATUSES، GENERAL_APPLICANT_STATUS_VALUES، GENERAL_JUDGE_STATUS_VALUES، GENERAL_ADMIN_STATUS_VALUES، generalStatusRoleOf، generalStatusValuesForRole، canTransitionGeneralStatus، MAX_GENERAL_RESEARCH_ENTRIES، AWARD_OPEN_STATUS، AWARD_GRIEVANCE_STATUS، statusLabel، isEditableStatus، canApplicantEdit، isGrievance، canEnterGrievance، AWARD_STATUS، AWARD_STATUS_VALUES، AWARD_STATUS_LABELS، SCIENTIFIC_PUBLISHING_TITLE، isAwardOpen، isInGrievancePeriod، makeAwardNotOpenGate، ENTRY_STATUS، ENTRY_STATUS_VALUES، ENTRY_STATUS_LABELS، getEffectiveStatus، getEffectiveRejectionReason، isEffectiveRejected، hasAnyRejectedEntry، getEffectiveStatusLabel، EFFECTIVE_STATUS_EXPR، EFFECTIVE_REJECTION_REASON_EXPR، matchEffectiveStatusValue، groupByEffectiveStatus، withEffectiveFields، JUDGE_PROGRESS_STATUS، JUDGE_PROGRESS_STATUS_VALUES، JUDGE_PROGRESS_LABELS، JUDGE_PROGRESS_COLORS، JUDGE_PROGRESS_TRANSITIONS، getJudgeProgressRules.
const STATUS = {
  DRAFT: "draft",
  PENDING: "pending",
  UNDER_REVIEW: "under_review",
  EVALUATED: "evaluated",
  FINISHED: "finished",
};

const APPLICATION_STATUS_VALUES = Object.values(STATUS);

 
const STATUS_LABELS = {
  [STATUS.DRAFT]: "مسودة",
  [STATUS.PENDING]: "معلّق",
  [STATUS.UNDER_REVIEW]: "قيد المراجعة",
  [STATUS.EVALUATED]: "تم التقييم",
  [STATUS.FINISHED]: "مُنجز",
};

 
// قيم قديمة مخزّنة في مستندات سابقة لهذه الجوائز: تُقرأ كحالة «تم التقييم»
// لأغراض التسمية والانتقالات، ولا تُعرَض كحالة قائمة.
const LEGACY_EVALUATED_STATUSES = ["grievance", "grievance_editing"];
const normalizeStatus = (status) =>
  LEGACY_EVALUATED_STATUSES.includes(status) ? STATUS.EVALUATED : status;

const JUDGES_COUNT = 3;

 
const GENERAL_AWARD_STATUS_VALUES = [STATUS.DRAFT, STATUS.PENDING, STATUS.UNDER_REVIEW, STATUS.EVALUATED, STATUS.FINISHED];
const GENERAL_AWARD_CHANGEABLE_STATUSES = GENERAL_AWARD_STATUS_VALUES.filter((s) => s !== STATUS.DRAFT);
const { maxResearches } = require("./scoring");
const MAX_GENERAL_RESEARCH_ENTRIES = maxResearches;

 
const GENERAL_APPLICANT_STATUS_VALUES = [STATUS.DRAFT, STATUS.PENDING];
const GENERAL_JUDGE_STATUS_VALUES = GENERAL_AWARD_CHANGEABLE_STATUSES.filter(
  (value) => value !== STATUS.EVALUATED && value !== STATUS.FINISHED,
);
const GENERAL_ADMIN_STATUS_VALUES = [...GENERAL_AWARD_STATUS_VALUES];

 
const GENERAL_STATUS_TRANSITIONS = {
  applicant: { [STATUS.DRAFT]: [STATUS.PENDING] },
  judge: { [STATUS.PENDING]: [STATUS.UNDER_REVIEW] },
  admin: Object.fromEntries(
    GENERAL_AWARD_STATUS_VALUES.map((from) => [
      from,
      GENERAL_ADMIN_STATUS_VALUES.filter((to) => to !== STATUS.DRAFT),
    ]),
  ),
};

 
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

const canTransitionGeneralStatus = (role, from, to) => {
  if (from === to) return true;
  const normalizedFrom = normalizeStatus(from);
  if (normalizedFrom === to) return true;
  const allowed =
    GENERAL_STATUS_TRANSITIONS[generalStatusRoleOf(role)]?.[normalizedFrom] || [];
  return allowed.includes(to);
};

 
const EDITABLE_STATUSES = [
  STATUS.DRAFT,
  STATUS.PENDING,
];

 
const statusLabel = (status) => STATUS_LABELS[normalizeStatus(status)] || status;

 
const isEditableStatus = (status) => EDITABLE_STATUSES.includes(status);

 
const canApplicantEdit = (applicationStatus, awardStatus) => {
  if (EDITABLE_STATUSES.includes(applicationStatus)) {
    return awardStatus === AWARD_OPEN_STATUS;
  }
  return false;
};

 
const isGrievance = () => false;

 
const canEnterGrievance = () => false;

const AWARD_STATUS = {
  DRAFT: "draft",
  OPEN: "open",
  CLOSED: "closed",
  GRIEVANCE: "grievance",
  FINISHED: "finished",
};

const AWARD_STATUS_VALUES = Object.values(AWARD_STATUS);

 
const AWARD_STATUS_LABELS = {
  [AWARD_STATUS.DRAFT]: "مسودة",
  [AWARD_STATUS.OPEN]: "مفتوحة",
  [AWARD_STATUS.CLOSED]: "مغلقة",
  [AWARD_STATUS.GRIEVANCE]: "قيد تظلم",
  [AWARD_STATUS.FINISHED]: "مُنجزة",
};

 
const AWARD_OPEN_STATUS = AWARD_STATUS.OPEN;

 
const AWARD_GRIEVANCE_STATUS = AWARD_STATUS.GRIEVANCE;

 
const SCIENTIFIC_PUBLISHING_TITLE = "جائزة مساهمة تكليف النشر العلمى";

 
const isAwardOpen = (award) => award?.status === AWARD_OPEN_STATUS;

 
const isInGrievancePeriod = (award) =>
  award?.status === AWARD_GRIEVANCE_STATUS;

 
const makeAwardNotOpenGate = (Application) => async (req, res, next) => {
  try {
    const application = await Application.findById(req.params.id)
      .select("awardId")
      .lean();
    if (!application?.awardId) return next();

    const Award = require("../../../models/global/Award");
    const award = await Award.findById(application.awardId).select("status").lean();
    if (award?.status !== AWARD_OPEN_STATUS) return next();

    const { GLOBAL_ERRORS } = require("../../../errors/encouraging/general");
    return res.status(409).json({
      success: false,
      code: "AWARD_STILL_OPEN",
      ...GLOBAL_ERRORS.AWARD_STILL_OPEN,
    });
  } catch (error) {
    return next(error);
  }
};

const ENTRY_STATUS = {
  PENDING: "pending",
  APPROVED: "approved",
  REJECTED: "rejected",
};

const ENTRY_STATUS_VALUES = Object.values(ENTRY_STATUS);

 
const ENTRY_STATUS_LABELS = {
  [ENTRY_STATUS.PENDING]: "معلّق",
  [ENTRY_STATUS.APPROVED]: "مقبول",
  [ENTRY_STATUS.REJECTED]: "مرفوض",
};

const isNonEmptyString = (value) =>
  typeof value === "string" && value.trim() !== "";

 
const getEffectiveStatus = (record) => {
  if (!record) return record;
  return isNonEmptyString(record.statusAfterGrievance)
    ? record.statusAfterGrievance.trim()
    : record.status;
};

 
const getEffectiveRejectionReason = (record) => {
  if (!record) return record;
  return isNonEmptyString(record.rejectionReasonAfterGrievance)
    ? record.rejectionReasonAfterGrievance.trim()
    : record.rejectionReason || null;
};

 
const isEffectiveRejected = (record) =>
  getEffectiveStatus(record) === ENTRY_STATUS.REJECTED;

 
const hasAnyRejectedEntry = (entries = []) => entries.some(isEffectiveRejected);

 
const getEffectiveStatusLabel = (record) =>
  ENTRY_STATUS_LABELS[getEffectiveStatus(record)] || getEffectiveStatus(record);

 
const withEffectiveFields = (doc) => {
  if (!doc) return doc;
  return {
    ...doc,
    effectiveStatus: getEffectiveStatus(doc),
    effectiveRejectionReason: getEffectiveRejectionReason(doc),
  };
};

 
const EFFECTIVE_STATUS_EXPR = {
  $cond: [
    {
      $gt: [
        {
          $strLenCP: {
            $trim: { input: { $ifNull: ["$statusAfterGrievance", ""] } },
          },
        },
        0,
      ],
    },
    { $trim: { input: "$statusAfterGrievance" } },
    "$status",
  ],
};

 
const EFFECTIVE_REJECTION_REASON_EXPR = {
  $cond: [
    {
      $gt: [
        {
          $strLenCP: {
            $trim: {
              input: { $ifNull: ["$rejectionReasonAfterGrievance", ""] },
            },
          },
        },
        0,
      ],
    },
    { $trim: { input: "$rejectionReasonAfterGrievance" } },
    { $ifNull: ["$rejectionReason", null] },
  ],
};

 
const matchEffectiveStatusValue = (status) => ({
  $match: { $expr: { $eq: [EFFECTIVE_STATUS_EXPR, status] } },
});

 
const groupByEffectiveStatus = () => ({
  $group: { _id: EFFECTIVE_STATUS_EXPR, count: { $sum: 1 } },
});

const JUDGE_PROGRESS_STATUS = {
  NOT_STARTED: "not_started",
  STARTED: "started",
  FINISHED: "finished",
};

const JUDGE_PROGRESS_STATUS_VALUES = Object.values(JUDGE_PROGRESS_STATUS);

const JUDGE_PROGRESS_LABELS = {
  [JUDGE_PROGRESS_STATUS.NOT_STARTED]: "لم يبدأ التحكيم",
  [JUDGE_PROGRESS_STATUS.STARTED]: "بدأ التحكيم",
  [JUDGE_PROGRESS_STATUS.FINISHED]: "أنهى التحكيم",
};


const JUDGE_PROGRESS_COLORS = {
  [JUDGE_PROGRESS_STATUS.NOT_STARTED]: "gray",
  [JUDGE_PROGRESS_STATUS.STARTED]: "yellow",
  [JUDGE_PROGRESS_STATUS.FINISHED]: "green",
};

 
const JUDGE_PROGRESS_TRANSITIONS = {
  [JUDGE_PROGRESS_STATUS.NOT_STARTED]: {
    next: [JUDGE_PROGRESS_STATUS.STARTED],
    action: "بدء التحكيم",
    description: "عند البدء في تقييم الطلب، ستتغير حالته من «لم يبدأ التحكيم» إلى «بدأ التحكيم».",
    reversible: false,
  },
  [JUDGE_PROGRESS_STATUS.STARTED]: {
    next: [JUDGE_PROGRESS_STATUS.FINISHED],
    action: "إنهاء التحكيم",
    description:
      "عند الانتهاء من التقييم، ستتغير الحالة من «بدأ التحكيم» إلى «أنهى التحكيم» ولا يمكن الرجوع إليها بعد ذلك.",
    reversible: false,
  },
  [JUDGE_PROGRESS_STATUS.FINISHED]: {
    next: [],
    action: "لا يوجد انتقال",
    description: "لقد أنهيت التحكيم على هذا الطلب، ولا توجد حالة أخرى بعده.",
    reversible: false,
  },
};

 
const getJudgeProgressRules = () => ({
  statuses: JUDGE_PROGRESS_STATUS,
  values: JUDGE_PROGRESS_STATUS_VALUES,
  labels: JUDGE_PROGRESS_LABELS,
  colors: JUDGE_PROGRESS_COLORS,
  transitions: JUDGE_PROGRESS_TRANSITIONS,
});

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
  canTransitionGeneralStatus,
  MAX_GENERAL_RESEARCH_ENTRIES,
  AWARD_OPEN_STATUS,
  AWARD_GRIEVANCE_STATUS,
  statusLabel,
  isEditableStatus,
  canApplicantEdit,
  isGrievance,
  canEnterGrievance,
  AWARD_STATUS,
  AWARD_STATUS_VALUES,
  AWARD_STATUS_LABELS,
  SCIENTIFIC_PUBLISHING_TITLE,
  isAwardOpen,
  isInGrievancePeriod,
  makeAwardNotOpenGate,
  ENTRY_STATUS,
  ENTRY_STATUS_VALUES,
  ENTRY_STATUS_LABELS,
  getEffectiveStatus,
  getEffectiveRejectionReason,
  isEffectiveRejected,
  hasAnyRejectedEntry,
  getEffectiveStatusLabel,
  EFFECTIVE_STATUS_EXPR,
  EFFECTIVE_REJECTION_REASON_EXPR,
  matchEffectiveStatusValue,
  groupByEffectiveStatus,
  withEffectiveFields,
  JUDGE_PROGRESS_STATUS,
  JUDGE_PROGRESS_STATUS_VALUES,
  JUDGE_PROGRESS_LABELS,
  JUDGE_PROGRESS_COLORS,
  JUDGE_PROGRESS_TRANSITIONS,
  getJudgeProgressRules,
};
