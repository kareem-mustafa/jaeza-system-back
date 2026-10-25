// مصدر الحقيقة الوحيد لأوزان تقييم القطاع الإنساني (الاستمارة الجديدة).
// أي تغيير في الأوزان يتم هنا فقط.
const { HUMAN_LIMITS_V2: H } = require("./evaluationLimits");

const HINDEX_POINTS = 1;
const CITATIONS_PER_POINT = 50;
const QUARTILE_POINTS = { q1: 4, q2: 3, q3: 2, q4: 1, other: 0 };
const RESEARCH_ROLES = ["باحث اول", "باحث مراسل"];
const RESEARCH_ROLE_POINTS = 0.5;
const THESES_PER_POINT = 3;
const PUBLISHED_WORK_POINTS = {
  international: 2,
  local: 1,
  chapter: 1, // V2: الفصل = 1 (كان 0.5)
  review: 0.5,
};

const toNum = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const round2 = (v) => Math.round(v * 100) / 100;
const cap = (v, max) => Math.min(max, Math.max(0, round2(v)));

const hasProof = (item) => !!item && (!!item.pdf || !!item.image);
const itemCount = (item) => {
  if (!item || item.active !== true || !hasProof(item)) return 0;
  if (item.count === undefined || item.count === null) return 1;
  return Math.max(0, toNum(item.count));
};

const calculateGrades = (application) => {
  const app = application || {};
  const details = [];
  const evaluation = {
    councilApprovedResearchScore: 0,
    internationalResearchEvaluationScore: { total: 0, researchRoleScore: 0, publicationTierScore: 0 },
    scientificActivity: {
      total: 0,
      awardsGrantsPatents: 0,
      scientificBodyMembership: 0,
      conferenceParticipation: 0,
      thesisSupervision: 0,
      combinedGroupScore: 0,
      publicationsScore: 0,
      reviewActivitiesScore: 0,
      translationWorksScore: 0,
      fundedResearchScore: 0,
    },
    communityActivitiesScore: 0,
    administrativePositionsScore: 0,
    finalScore: 0,
  };
  return { evaluation, scoreDetails: details };
};

const SCORE_INFO = {
  "scipScore.hindexScore": {
    label: "درجة مؤشر هيرش (H-index)",
    hint: `${HINDEX_POINTS} لكل مؤشر، بحد أقصى ${0}`,
  },
  "scipScore.citationsScore": {
    label: "درجة الاقتباسات",
    hint: `درجة لكل ${CITATIONS_PER_POINT} استشهاد كامل، بحد أقصى ${0}`,
  },
  "scipScore.total": {
    label: "إجمالي النشر العلمي الدولي",
    hint: `مجموع h-index والاقتباسات، بحد أقصى ${0}`,
  },
  "internationalResearchEvaluationScore.quartileScore": {
    label: "درجة الربع (Quartile)",
    hint: `تصنيف Web of Science: q1=4، q2=3، q3=2، q4=1، بحد أقصى ${0}`,
  },
  "internationalResearchEvaluationScore.researchRoleScore": {
    label: "درجة دور الباحث",
    hint: `${RESEARCH_ROLE_POINTS} لكل باحث أول أو مراسل، بحد أقصى ${0}`,
  },
  "internationalResearchEvaluationScore.total": {
    label: "إجمالي التقييم العلمي للبحوث الدولية",
    hint: `مجموع دور الباحث والربع، بحد أقصى ${0}`,
  },
  "scientificActivity.awardsGrantsPatents": {
    label: "الجوائز والمنح وبراءات الاختراع",
    hint: `حسب النطاق (عالمي/إقليمي/محلي)، بحد أقصى ${0}`,
  },
  "scientificActivity.scientificBodyMembership": {
    label: "العضوية في الهيئات العلمية",
    hint: `هيئات التحرير الدولية والمحلية والجمعيات المتخصصة، بحد أقصى ${0}`,
  },
  "scientificActivity.conferenceParticipation": {
    label: "المشاركة في المؤتمرات",
    hint: `مؤتمرات دولية ومحلية وتنظيم الجلسات، بحد أقصى ${0}`,
  },
  "scientificActivity.thesisSupervision": {
    label: "الإشراف على الرسائل",
    hint: `درجة لكل ${THESES_PER_POINT} رسائل (درجة كاملة فقط)، بحد أقصى ${0}`,
  },
  "scientificActivity.publishedWorks": {
    label: "المؤلفات العلمية",
    hint: `حسب نوع المؤلف (دولي/محلي/فصل/مراجعة)، بحد أقصى ${0}`,
  },
  "scientificActivity.reviewActivities": {
    label: "أنشطة التحكيم والمراجعة",
    hint: `مجلات دولية ورسائل وكتب، بحد أقصى ${0}`,
  },
  "scientificActivity.fundedResearch": {
    label: "الأبحاث الممولة",
    hint: `باحث رئيسي ومشارك ومعامل ومراكز (مشروع الجامعة 0.5)، بحد أقصى ${0}`,
  },
  "scientificActivity.communityActivities": {
    label: "الأنشطة المجتمعية",
    hint: `درجة لكل نشاط، بحد أقصى ${0}`,
  },
  "scientificActivity.total": {
    label: "إجمالي النشاط العلمي",
    hint: `مجموع كل بنود النشاط العلمي، بحد أقصى ${0}`,
  },
  finalScore: {
    label: "الدرجة النهائية",
    hint: `مجموع كل الأقسام، بحد أقصى ${H.finalScore}`,
  },
};

const QUARTILE_KEYS = ["q1", "q2", "q3", "q4"];

const buildQuartileBreakdown = (application) => {
  const breakdown = {};
  for (const key of QUARTILE_KEYS) breakdown[key] = 0;
  for (const entry of application?.internationalResearchEvaluation || []) {
    const wos = entry?.wosClassification;
    if (!wos?.active || !wos.wosQuartile) continue;
    const key = QUARTILE_KEYS.includes(wos.wosQuartile) ? wos.wosQuartile : "other";
    breakdown[key] += 1;
  }
  return breakdown;
};

const decorateScoreDetails = (details, application) => {
  if (!Array.isArray(details)) return details;
  const quartileBreakdown = buildQuartileBreakdown(application);
  return details.map((detail) => {
    const info = SCORE_INFO[detail?.key] || {};
    const decorated = {
      ...detail,
      label: info.label,
      hint: info.hint,
      max: detail?.limit,
      suggested: detail?.score,
    };
    if (detail?.key === "internationalResearchEvaluationScore.quartileScore") {
      decorated.breakdown = quartileBreakdown;
    }
    return decorated;
  });
};

const Grades = require("../../../models/superiority/human/grades");

const upsertSuggestedGrades = async (application) => {
  const { evaluation, scoreDetails } = calculateGrades(application);
  return Grades.findOneAndUpdate(
    { application: application._id },
    {
      awardId: application.awardId,
      applicantId: application.applicantId,
      application: application._id,
      evaluation,
      scoreDetails,
    },
    { upsert: true, returnDocument: "after" },
  );
};

module.exports = {
  HUMAN_LIMITS_V2: H,
  calculateGrades,
  upsertSuggestedGrades,
  decorateScoreDetails,
};
