// أدوات مشترك: STATUS، APPLICATION_STATUS_VALUES، SCIENTIFIC_PUBLISHING_STATUS_VALUES، SUPERIORITY_STATUS_VALUES، ENCOURAGING_STATUS_VALUES، STATUS_LABELS، EDITABLE_STATUSES، CHANGEABLE_STATUSES.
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

 
const STATUS_LABELS = {
  [STATUS.DRAFT]: "مسودة",
  [STATUS.PENDING]: "معلّق",
  [STATUS.UNDER_REVIEW]: "قيد المراجعة",
  [STATUS.EVALUATED]: "تم التقييم",
  [STATUS.FINISHED]: "مُنجز",
  [STATUS.GRIEVANCE]: "قيد تظلم",
  [STATUS.GRIEVANCE_EDITING]: "قيد تعديل الطلب بعد التظلم",
};

 
const SCIENTIFIC_PUBLISHING_STATUS_VALUES = APPLICATION_STATUS_VALUES;

 
const SUPERIORITY_STATUS_VALUES = [
  STATUS.DRAFT,
  STATUS.PENDING,
  STATUS.UNDER_REVIEW,
  STATUS.EVALUATED,
];

 
const MAX_ENTRIES = 3;

 
const SCIENTIFIC_PUBLISHING_JUDGES_COUNT = 1;
const JUDGES_COUNT = 3;

 
const MAX_JUDGES = SCIENTIFIC_PUBLISHING_JUDGES_COUNT;

 
const MAX_GENERAL_RESEARCH_ENTRIES = 6;

 
const ENCOURAGING_STATUS_VALUES = [...SUPERIORITY_STATUS_VALUES];
const ENCOURAGING_CHANGEABLE_STATUSES = ENCOURAGING_STATUS_VALUES.filter(
  (s) => s !== STATUS.DRAFT,
);
const MAX_ENCOURAGING_RESEARCH_ENTRIES = 5;
const HUMAN_AWARD_STATUS_VALUES = ENCOURAGING_STATUS_VALUES;
const HUMAN_AWARD_CHANGEABLE_STATUSES = ENCOURAGING_CHANGEABLE_STATUSES;
 
const MAX_HUMAN_RESEARCH_ENTRIES = null;

 
const HUMAN_APPLICANT_STATUS_VALUES = [STATUS.DRAFT, STATUS.PENDING];
const HUMAN_JUDGE_STATUS_VALUES = HUMAN_AWARD_CHANGEABLE_STATUSES.filter(
  (value) => value !== STATUS.EVALUATED,
);
const HUMAN_ADMIN_STATUS_VALUES = [...HUMAN_AWARD_STATUS_VALUES];

 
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

 
const MAX_GENERAL_JUDGES = JUDGES_COUNT;

 
const EDITABLE_STATUSES = [
  STATUS.DRAFT,
  STATUS.PENDING,
  STATUS.GRIEVANCE_EDITING,
];

 
const CHANGEABLE_STATUSES = APPLICATION_STATUS_VALUES.filter(
  (s) => s !== STATUS.DRAFT,
);

 
const SUPERIORITY_CHANGEABLE_STATUSES = SUPERIORITY_STATUS_VALUES.filter(
  (s) => s !== STATUS.DRAFT,
);

 
const {
  AWARD_OPEN_STATUS,
  AWARD_GRIEVANCE_STATUS,
} = require("./awardStatus");

 
const statusLabel = (status) => STATUS_LABELS[status] || status;

 
const isEditableStatus = (status) => EDITABLE_STATUSES.includes(status);

 
const canApplicantEdit = (applicationStatus, awardStatus) => {
  if (applicationStatus === STATUS.GRIEVANCE_EDITING) {
    return awardStatus === AWARD_GRIEVANCE_STATUS;
  }
  if (EDITABLE_STATUSES.includes(applicationStatus)) {
    return awardStatus === AWARD_OPEN_STATUS;
  }
  return false;
};

 
const isGrievance = (status) => status === STATUS.GRIEVANCE;

 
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