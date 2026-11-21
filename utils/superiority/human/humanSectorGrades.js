const { sanitizeResearchEvaluations } = require("../../researchEvaluationRows");
const {
  sanitizeReviewer,
  sanitizeEvaluationNotes,
  sanitizeResearchScoreNotes,
} = require("../../evaluationMetaFields");
// المصدر الوحيد لدرجات التفوق في القطاع الإنساني (استمارة أ = 55 / ب = 45 — ملف "عناصر التحكيم").
//
// المسؤوليات:
//  1) computeHumanScores: حساب كل الدرجات server-side من بيانات الطلب (قيم الـ client بتتتجاهل)
//     اعتمادًا على محرك humanCScoring (V2) وحدود evaluationLimits.HUMAN_LIMITS_V2.
//  2) buildEvaluationDoc: قصّ الدرجات على الحدود وبناء إجماليات الاستمارة.
//  3) calculateGrades: التقييم الكامل + scoreDetails بتفصيل أسس الاحتساب.
//  4) upsertSuggestedGrades: حفظ الدرجات المقترحة في Grades (نفس شكل الموديل V2).
//  5) decorateScoreDetails: إضافة label/hint/max/suggested للعرض في الواجهة.
//
// أي تعديل في الأوزان يتم في evaluationLimits.js + humanCScoring.js فقط.

const { HUMAN_LIMITS_V2 } = require("./evaluationLimits");
const {
  calculateCouncilResearchScoreV2,
  calculateInternationalResearchScoreV2,
  calculateAwardsScoreV2,
  calculateThesisScoreV2,
  calculateBodyMembershipScoreV2,
  calculateConferenceScoreV2,
  calculateCombinedGroupBreakdownV2,
  calculateStudentCommunityActivitiesScoreV2,
  calculatePromotionCommitteeScore,
  calculateQualityScore,
  calculateAdminPositionsScore,
  calculateCaravansConsultationsScore,
  calculateCommunityProgramsScore,
  calculateCharitableAssociationsScore,
  calculatePublicServiceWorksScore,
  calculateNationalProjectsScore,
  calculateStudyProgramsScore,
} = require("./humanCScoring");

// ───────── الثوابت (مطابقة لاستمارة أ = 55 / ب = 45) ─────────

// قسم ب: بنود 1-5 (لكل بند سقف 7)
const PART1_KEYS = [
  "awardsGrantsPatents",
  "scientificBodyMembership",
  "conferenceParticipation",
  "thesisSupervision",
  "combinedGroupScore",
];
// مكونات بلوك 5: بتتخزن للعرض بس وما بتدخلش في المجموع
const BLOCK5_COMPONENT_KEYS = [
  "publicationsScore",
  "reviewActivitiesScore",
  "translationWorksScore",
  "fundedResearchScore",
];
// بلوك 6 (الأنشطة الإدارية والمجتمعية): المجموع بيتقص عند 10
const BLOCK6_KEYS = [
  "studyPrograms",
  "nationalProjects",
  "caravansConsultations",
  "communityPrograms",
  "charitableAssociations",
  "publicServiceWorks",
  "qualityActivities",
  "studentCommunityActivities",
  "administrativePositions",
];

const toNum = (value) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};
const round2 = (value) => Math.round(value * 100) / 100;
const clamp = (value, max) => Math.min(Math.max(toNum(value), 0), max);

// ───────── الحسابات ─────────

// حصّة أ: أبحاث المجلس (20) + الأبحاث الدولية (35)، وقسم ب: بنود 1-5 (7) + بلوك 6 (10) = 45.
const computeHumanScores = (application, now) => {
  if (!application) return {};
  const sa = application.scientificActivity || {};
  const communityActivities = sa.communityActivities || [];
  const scores = {};

  // ب - بنود 1-5 (السقف الفردي 7)
  scores.awardsGrantsPatents = calculateAwardsScoreV2(sa.awardsGrantsPatents, HUMAN_LIMITS_V2);
  scores.scientificBodyMembership = calculateBodyMembershipScoreV2(sa.scientificBodyMembership);
  scores.conferenceParticipation = calculateConferenceScoreV2(sa.conferenceParticipation, HUMAN_LIMITS_V2);
  scores.thesisSupervision = calculateThesisScoreV2(sa.thesisSupervision?.isSupervised?.count, HUMAN_LIMITS_V2);

  // بند 5: مؤلفات + تحكيم + ترجمة + مشروعات ممولة + لجان ترقيات (مقصوص عند 7)
  const combined = calculateCombinedGroupBreakdownV2(sa);
  const promotionScore = calculatePromotionCommitteeScore(communityActivities);
  scores.combinedGroupScore = clamp(combined.raw + promotionScore, HUMAN_LIMITS_V2.combinedGroupScore.total);
  scores.publicationsScore = combined.publicationsScore;
  scores.reviewActivitiesScore = combined.reviewActivitiesScore;
  scores.translationWorksScore = combined.translationWorksScore;
  scores.fundedResearchScore = combined.fundedResearchScore;

  // ب - بند 6 (كل بند بسقفه، والمجموع بيتقص عند 10 في buildEvaluationDoc)
  scores.studyPrograms = calculateStudyProgramsScore(communityActivities);
  scores.nationalProjects = calculateNationalProjectsScore(communityActivities);
  scores.caravansConsultations = calculateCaravansConsultationsScore(communityActivities);
  scores.communityPrograms = calculateCommunityProgramsScore(communityActivities);
  scores.charitableAssociations = calculateCharitableAssociationsScore(communityActivities);
  scores.publicServiceWorks = calculatePublicServiceWorksScore(communityActivities);
  scores.qualityActivities = calculateQualityScore(communityActivities); // مدير 3 / رئيس معيار 2 / عضو 1
  scores.administrativePositions = calculateAdminPositionsScore(sa.administrativePositions); // 5 / 4 / 3
  scores.studentCommunityActivities = calculateStudentCommunityActivitiesScoreV2(communityActivities, HUMAN_LIMITS_V2);
  scores.universityActivities = 0; // الورقة مفيهاش درجة ليها

  return {
    councilApprovedResearchScore: calculateCouncilResearchScoreV2(application.councilApprovedResearch, now),
    internationalResearchEvaluationScore: {
      total: calculateInternationalResearchScoreV2(application.internationalResearchEvaluation, now),
    },
    scientificActivity: scores,
  };
};

// بيبني تقييم كامل (الدرجات مقصوصة على الحدود + الإجماليات)
const buildEvaluationDoc = ({
  councilApprovedResearchScore = 0,
  internationalResearchEvaluationScore = {},
  scientificActivity = {},
  researchScores,
  researchEvaluations,
  reviewer,
  notes,
} = {}) => {
  // أ: أبحاث المجلس (20) + الأبحاث الدولية (35) = 55
  const council = clamp(councilApprovedResearchScore, HUMAN_LIMITS_V2.councilResearch.total);
  const international = {
    total: clamp(internationalResearchEvaluationScore.total, HUMAN_LIMITS_V2.internationalResearch.total),
  };

  // ب: بنود 1-5 (7 لكل بند) + بلوك 6 (المجموع مقصوص عند 10) = 45
  const activity = {};

  let part1Sum = 0;
  for (const key of PART1_KEYS) {
    activity[key] = clamp(scientificActivity[key], HUMAN_LIMITS_V2[key].total);
    part1Sum += activity[key];
  }

  for (const key of BLOCK5_COMPONENT_KEYS) {
    activity[key] = clamp(scientificActivity[key], Infinity);
  }

  let block6Sum = 0;
  for (const key of BLOCK6_KEYS) {
    activity[key] = clamp(scientificActivity[key], HUMAN_LIMITS_V2[key].total);
    block6Sum += activity[key];
  }
  activity.universityActivities = 0;

  const scientificActivityTotal = clamp(part1Sum + Math.min(block6Sum, HUMAN_LIMITS_V2.block6.total), HUMAN_LIMITS_V2.sectionB.total);
  const finalScore = clamp(council + international.total + scientificActivityTotal, HUMAN_LIMITS_V2.finalScore);

  const researchEvaluationRows = sanitizeResearchEvaluations(researchEvaluations);
  const researchScoreNotes = sanitizeResearchScoreNotes(researchScores);
  const reviewerInfo = sanitizeReviewer(reviewer);
  const itemNotes = sanitizeEvaluationNotes(notes);

  return {
    councilApprovedResearchScore: council,
    internationalResearchEvaluationScore: international,
    scientificActivity: activity,
    scientificActivityTotal, // مجموع قسم ب (الأنشطة)، الاسم محفوظ للتوافق مع الـ PDF
    finalScore,
    ...(researchScoreNotes ? { researchScores: researchScoreNotes } : {}),
    ...(researchEvaluationRows ? { researchEvaluations: researchEvaluationRows } : {}),
    ...(reviewerInfo ? { reviewer: reviewerInfo } : {}),
    ...(itemNotes ? { notes: itemNotes } : {}),
  };
};

// ───────── تفصيل أسس الاحتساب (scoreDetails) ─────────

const DETAIL_LIMITS = {
  council: 20,
  international: 35,
  researchRole: 4,
  publicationTier: 16,
  part1: 7,
  part1Total: 35,
  sectionB: 45,
  block6: 10,
  finalScore: 100,
};

const BLOCK6_ITEM_LIMITS = {
  studyPrograms: 2,
  nationalProjects: 3,
  caravansConsultations: 2,
  communityPrograms: 2,
  charitableAssociations: 2,
  publicServiceWorks: 2,
  qualityActivities: 10,
  studentCommunityActivities: 10,
  administrativePositions: 10,
};

const PART1_FORMULAS = {
  awardsGrantsPatents: "عالمي 2، إقليمي 1، محلي 0.5 — بحد أقصى 7",
  scientificBodyMembership: "هيئة دولية 1، جمعية متخصصة 0.5، محلية 0.5 — بحد أقصى 7",
  conferenceParticipation: "مؤتمر دولي 1، محلي/تنظيم/معارض 0.5 — بحد أقصى 7",
  thesisSupervision: "درجة لكل رسالتين (ماجستير أو دكتوراه) — بحد أقصى 7",
  combinedGroupScore: "مؤلفات + تحكيم + ترجمة + مشروعات ممولة + لجان ترقيات — بحد أقصى 7",
};

const BLOCK6_FORMULAS = {
  studyPrograms: "درجتان لكل برنامج",
  nationalProjects: "ثلاث درجات بحد أقصى 3",
  caravansConsultations: "درجتان بحد أقصى درجتين",
  communityPrograms: "درجتان بحد أقصى درجتين",
  charitableAssociations: "درجتان بحد أقصى درجتين",
  publicServiceWorks: "درجتان بحد أقصى درجتين",
  qualityActivities: "مدير وحدة الجودة 3، رئيس معيار 2، عضو 1",
  studentCommunityActivities: "درجتان لكل نشاط",
  administrativePositions: "رئيس جامعة/نائب 5، عميد/وكيل 4، رئيس قسم/مدير برنامج 3",
};

// مفاتيح التفصيل متوافقة مع واجهة المتقدم/المحكّم:
//  - شاشة تفاصيل الطلب بتقرأ مفاتيح scientificActivity.*
//  - شاشة تقييم المحكّم بتقرأ مفاتيح block6.* + .total لكل مجموعة
const buildScoreDetails = (evaluation) => {
  const sa = evaluation.scientificActivity || {};
  const research = evaluation.internationalResearchEvaluationScore || {};
  const details = [];

  details.push({
    key: "councilApprovedResearchScore.councilApprovedResearchScore",
    formula: "أ-1: حسب شريحة تقييم المجلس (7 / 5-6 / 3-4 / 1-2) ومتخصصة/غير متخصصة — آخر 5 سنين، بحد أقصى 20",
    score: evaluation.councilApprovedResearchScore,
    limit: DETAIL_LIMITS.council,
  });
  details.push({
    key: "councilApprovedResearchScore.total",
    formula: "إجمالي أبحاث المجلس الأعلى",
    score: evaluation.councilApprovedResearchScore,
    limit: DETAIL_LIMITS.council,
  });
  details.push({
    key: "internationalResearchEvaluationScore.total",
    formula: "أ-2: جدول الربع (Q1-Q4) × دور الباحث (وحيد/مراسل/مشارك) × التخصص — آخر 5 سنين، بحد أقصى 35",
    score: research.total,
    limit: DETAIL_LIMITS.international,
  });
  // للتوافق مع شاشة تقييم المحكّم: الحقول دي بتتنحسب تلقائيًا ضمن جدول الأبحاث الدولية
  details.push({
    key: "internationalResearchEvaluationScore.researchRoleScore",
    formula: "بيُحسب تلقائيًا في النظام ضمن جدول الأبحاث الدولية",
    score: null,
    limit: DETAIL_LIMITS.researchRole,
  });
  details.push({
    key: "internationalResearchEvaluationScore.publicationTierScore",
    formula: "بيُحسب تلقائيًا في النظام ضمن جدول الأبحاث الدولية",
    score: null,
    limit: DETAIL_LIMITS.publicationTier,
  });

  let part1Sum = 0;
  for (const key of PART1_KEYS) {
    details.push({
      key: `scientificActivity.${key}`,
      formula: PART1_FORMULAS[key] || "",
      score: sa[key],
      limit: DETAIL_LIMITS.part1,
    });
    part1Sum += toNum(sa[key]);
  }
  for (const key of BLOCK5_COMPONENT_KEYS) {
    details.push({
      key: `scientificActivity.${key}`,
      formula: "مكوّن من بند 5 (للعرض فقط)",
      score: sa[key],
      limit: null,
    });
  }
  details.push({
    key: "scientificActivity.part1Total",
    formula: "بنود 1-5 (7 لكل بند)",
    score: round2(part1Sum),
    limit: DETAIL_LIMITS.part1Total,
  });

  let block6Sum = 0;
  for (const key of BLOCK6_KEYS) {
    const limit = BLOCK6_ITEM_LIMITS[key] ?? DETAIL_LIMITS.block6;
    for (const prefix of ["scientificActivity", "block6"]) {
      details.push({
        key: `${prefix}.${key}`,
        formula: BLOCK6_FORMULAS[key] || "",
        score: sa[key],
        limit,
      });
    }
    block6Sum += toNum(sa[key]);
  }
  details.push({
    key: "block6.total",
    formula: "بند 6: المشاركة في البرامج والقوافل والاستشارات والخدمات المجتمعية والجودة والمناصب الإدارية — بحد أقصى 10",
    score: round2(Math.min(block6Sum, DETAIL_LIMITS.block6)),
    limit: DETAIL_LIMITS.block6,
  });
  details.push({
    key: "scientificActivityTotal",
    formula: "بنود 1-5 (7 لكل بند) + بلوك 6 (بحد أقصى 10) — إجمالي قسم ب بحد أقصى 45",
    score: evaluation.scientificActivityTotal,
    limit: DETAIL_LIMITS.sectionB,
  });
  details.push({
    key: "finalScore",
    formula: "قسم أ (55) + قسم ب (45) — بحد أقصى 100",
    score: evaluation.finalScore,
    limit: DETAIL_LIMITS.finalScore,
  });

  return details;
};

// ───────── العرض (label/hint للواجهة) ─────────

const SCORE_INFO = {
  "councilApprovedResearchScore.councilApprovedResearchScore": {
    label: "قسم أ — أبحاث المجلس الأعلى",
    hint: "حسب شريحة تقييم المجلس ومتخصصة/غير متخصصة — بحد أقصى 20 درجة",
  },
  "councilApprovedResearchScore.total": {
    label: "قسم أ — أبحاث المجلس الأعلى (الإجمالي)",
    hint: "بحد أقصى 20 درجة",
  },
  "internationalResearchEvaluationScore.total": {
    label: "قسم أ — التقييم العلمي للأبحاث الدولية (الإجمالي)",
    hint: "جدول الربع × دور الباحث × التخصص — بحد أقصى 35 درجة",
  },
  "internationalResearchEvaluationScore.researchRoleScore": {
    label: "الأبحاث الدولية — دور الباحث",
    hint: "بيُحسب تلقائيًا في النظام ضمن جدول الأبحاث الدولية",
  },
  "internationalResearchEvaluationScore.publicationTierScore": {
    label: "الأبحاث الدولية — درجة مستوى النشر",
    hint: "بيُحسب تلقائيًا في النظام ضمن جدول الأبحاث الدولية",
  },
  "scientificActivity.awardsGrantsPatents": {
    label: "النشاط العلمي — الجوائز والمنح وبراءات الاختراع",
    hint: "عالمي 2، إقليمي 1، محلي 0.5 — بحد أقصى 7 درجات",
  },
  "scientificActivity.scientificBodyMembership": {
    label: "النشاط العلمي — العضوية في الهيئات العلمية",
    hint: "هيئة دولية 1، جمعية متخصصة 0.5، محلية 0.5 — بحد أقصى 7 درجات",
  },
  "scientificActivity.conferenceParticipation": {
    label: "النشاط العلمي — المشاركة في المؤتمرات",
    hint: "مؤتمر دولي مع بحث 1، محلي 0.5، تنظيم/معارض 0.5 — بحد أقصى 7 درجات",
  },
  "scientificActivity.thesisSupervision": {
    label: "النشاط العلمي — الإشراف على الرسائل",
    hint: "درجة لكل رسالتين — بحد أقصى 7 درجات",
  },
  "scientificActivity.combinedGroupScore": {
    label: "النشاط العلمي — المؤلفات والتحكيم والترجمة والمشروعات الممولة ولجان الترقيات",
    hint: "المجموع بحد أقصى 7 درجات",
  },
  "scientificActivity.studyPrograms": { label: "بلوك 6 — إعداد البرامج الدراسية", hint: "درجتان لكل برنامج" },
  "scientificActivity.nationalProjects": { label: "بلوك 6 — المشاريع القومية", hint: "ثلاث درجات بحد أقصى 3" },
  "scientificActivity.caravansConsultations": { label: "بلوك 6 — القوافل والاستشارات", hint: "بحد أقصى درجتين" },
  "scientificActivity.communityPrograms": { label: "بلوك 6 — برامج ذات مردود مجتمعي", hint: "بحد أقصى درجتين" },
  "scientificActivity.charitableAssociations": { label: "بلوك 6 — الجمعيات الخيرية", hint: "بحد أقصى درجتين" },
  "scientificActivity.publicServiceWorks": { label: "بلوك 6 — أعمال الخدمة العامة", hint: "بحد أقصى درجتين" },
  "scientificActivity.qualityActivities": { label: "بلوك 6 — أعمال الجودة", hint: "مدير وحدة 3، رئيس معيار 2، عضو 1" },
  "scientificActivity.studentCommunityActivities": { label: "بلوك 6 — الأنشطة الطلابية والمجتمعية", hint: "درجتان لكل نشاط" },
  "scientificActivity.administrativePositions": { label: "بلوك 6 — المناصب الإدارية", hint: "رئيس جامعة/نائب 5، عميد/وكيل 4، رئيس قسم/مدير برنامج 3" },
  "block6.total": {
    label: "بلوك 6 — الأنشطة الإدارية والمجتمعية (الإجمالي)",
    hint: "بحد أقصى 10 درجات",
  },
  "scientificActivity.part1Total": {
    label: "بنود 1-5 (الإجمالي)",
    hint: "7 درجات لكل بند — بحد أقصى 35",
  },
  scientificActivityTotal: {
    label: "قسم ب — إجمالي النشاط العلمي (45)",
    hint: "بنود 1-5 + بلوك 6 — بحد أقصى 45 درجة",
  },
  finalScore: {
    label: "الدرجة النهائية",
    hint: "قسم أ (55) + قسم ب (45) — بحد أقصى 100 درجة",
  },
};

const decorateScoreDetails = (details, application) => {
  if (!Array.isArray(details)) return details;
  return details.map((detail) => {
    const info = SCORE_INFO[detail?.key] || {};
    return {
      ...detail,
      label: info.label,
      hint: info.hint,
      max: detail?.limit,
      suggested: detail?.score,
    };
  });
};

// ───────── الحفظ ─────────

const upsertSuggestedGrades = async (application, now) => {
  const Grades = require("../../../models/superiority/human/grades");
  const { evaluation, scoreDetails } = calculateGrades(application, now);
  return Grades.findOneAndUpdate(
    { application: application._id },
    {
      $set: {
        awardId: application.awardId,
        applicantId: application.applicantId,
        application: application._id,
        evaluation,
        scoreDetails,
      },
    },
    { upsert: true, returnDocument: "after" },
  );
};

const calculateGrades = (application, now) => {
  const evaluation = buildEvaluationDoc(computeHumanScores(application, now));
  const scoreDetails = buildScoreDetails(evaluation);
  return { evaluation, scoreDetails };
};

module.exports = {
  HUMAN_LIMITS_V2,
  computeHumanScores,
  buildEvaluationDoc,
  calculateGrades,
  upsertSuggestedGrades,
  decorateScoreDetails,
};
