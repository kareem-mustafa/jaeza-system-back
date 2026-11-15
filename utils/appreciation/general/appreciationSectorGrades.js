// مصدر الحقيقة الوحيد لدرجات الجائزة التقديرية — قطاع عام (العلوم).
// الاستمارة: أ = النشر العلمي الدولي 40 (H-index 25 + الاستشهادات 15)
//           ب = الأنشطة العلمية 40 (بنود 1-6 × 5 + المشروعات 10)
//           ج = الأنشطة المجتمعية والمناصب 20 (أنشطة 15 + مناصب 5)
// الموديل: models/appreciation/general/grades.js (نفس الأشكال والأرقام).

const EVALUATION_LIMITS = {
  scipScore: { total: 40, hindexScore: 25, citationsScore: 15 },
  scientificActivity: {
    total: 40,
    awardsGrantsPatents: 5,
    scientificBodyMembership: 5,
    conferenceParticipation: 5,
    thesisSupervision: 5,
    publishedWorks: 5,
    reviewActivities: 5,
    fundedResearch: 10,
  },
  communityActivity: { total: 20, communityActivitySub: 15, administrativePositions: 5 },
  finalScore: 100,
};

// درجة لكل H-index واحد (بحد أقصى 25) — لازم إثبات (صورة/ملف سكوبس)
const HINDEX_POINTS = 1;
// درجة لكل 100 استشهاد كاملة (بحد أقصى 15)
const CITATIONS_PER_POINT = 100;

// درجة لكل 3 رسائل ماجستير أو دكتوراه (درجة كاملة فقط)
const THESES_PER_POINT = 3;

const PUBLISHED_WORK_POINTS = {
  international: 2, // كتاب منشور دولي
  local: 1, // كتاب منشور محلي
  chapter: 0.5, // فصل في كتاب
  review: 0.5, // بحث مرجعي Review
};

const toNum = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const round2 = (v) => Math.round(v * 100) / 100;
const cap = (v, max) => Math.min(max, Math.max(0, round2(v)));

// لا يُحتسب العنصر إلا إذا كان له إثبات مرفوع (pdf / صورة)
const hasProof = (item) => !!item && (!!item.pdf || !!item.image);

// لا يُحتسب عنصر itemFlag إلا إذا كان active وله إثبات.
// إذا لم يُرسل العدد نعتبره 1، وإذا أُرسل (حتى 0) نحترمه.
const itemCount = (item) => {
  if (!item || item.active !== true || !hasProof(item)) return 0;
  if (item.count === undefined || item.count === null) return 1;
  return Math.max(0, toNum(item.count));
};

const ADMIN_POSITION_POINTS = {
  "رئيس جامعة": 5,
  "نائب رئيس جامعة": 5,
  "مناصب مرموقة خارج الجامعة": 5,
  "عميد كلية": 4,
  "وكيل كلية": 4,
  "رئيس قسم": 3,
  "مدير برنامج أكاديمي": 3,
};

const titlesOf = (entry) => (Array.isArray(entry?.title) ? entry.title : entry?.title ? [entry.title] : []);

// ───────── أ: النشر العلمي الدولي (40) ─────────

const calculateScipScore = (app) => {
  const ip = app?.internationalPublishing || {};
  const hasScopusProof = !!ip.image || !!ip.pdf;
  const hindexScore = hasScopusProof ? cap(toNum(ip.hIndex) * HINDEX_POINTS, EVALUATION_LIMITS.scipScore.hindexScore) : 0;
  const citationsScore = hasScopusProof ? cap(Math.floor(toNum(ip.citations) / CITATIONS_PER_POINT), EVALUATION_LIMITS.scipScore.citationsScore) : 0;
  const total = cap(hindexScore + citationsScore, EVALUATION_LIMITS.scipScore.total);
  return { hindexScore, citationsScore, total };
};

// ───────── ب: الأنشطة العلمية (40) ─────────

const calculateAwardsGrantsPatents = (agp) => {
  const global = agp?.isGlobal || {};
  const regional = agp?.isRegional || {};
  const local = agp?.isLocal || {};
  const raw =
    2 * (itemCount(global.award) + itemCount(global.grants) + itemCount(global.patents)) +
    1 * (itemCount(regional.award) + itemCount(regional.grants)) +
    0.5 * itemCount(local.award);
  return cap(raw, EVALUATION_LIMITS.scientificActivity.awardsGrantsPatents);
};

const calculateBodyMembership = (body) =>
  cap(
    itemCount(body?.isInternational) * 1 + itemCount(body?.isSpecial) * 1 + itemCount(body?.isLocal) * 0.5,
    EVALUATION_LIMITS.scientificActivity.scientificBodyMembership,
  );

// الاستمارة التقديرية مفيهاش بنود المعارض الفنية — بتتجاهل صامتة
const calculateConferenceParticipation = (conf) =>
  cap(
    itemCount(conf?.isInternationalConference) * 1 +
      itemCount(conf?.isLocalConference) * 0.5 +
      itemCount(conf?.isParticipatingConference) * 0.5,
    EVALUATION_LIMITS.scientificActivity.conferenceParticipation,
  );

const calculateThesisSupervision = (count) =>
  cap(Math.floor(itemCount(count) / THESES_PER_POINT), EVALUATION_LIMITS.scientificActivity.thesisSupervision);

const calculatePublishedWorks = (works) => {
  if (!Array.isArray(works)) return 0;
  const raw = works.reduce((sum, w) => {
    if (!hasProof(w)) return sum;
    return sum + (PUBLISHED_WORK_POINTS[w?.scope] || 0);
  }, 0);
  return cap(raw, EVALUATION_LIMITS.scientificActivity.publishedWorks);
};

// التحكيم: 0.5 لكل (مجلة دولية/رسالة/كتاب/تحكيم لجان الترقيات)
const calculateReviewActivities = (review) =>
  cap(
    0.5 *
      (itemCount(review?.isInternational) +
        itemCount(review?.isThesis) +
        itemCount(review?.isBook) +
        itemCount(review?.isPromotionCommittee)),
    EVALUATION_LIMITS.scientificActivity.reviewActivities,
  );

const calculateFundedResearch = (funded) =>
  cap(
    1.5 * itemCount(funded?.isMain) +
      1 * itemCount(funded?.isParticipant) +
      2 * itemCount(funded?.isCenterOrLab) +
      0.5 * itemCount(funded?.isUni),
    EVALUATION_LIMITS.scientificActivity.fundedResearch,
  );

// ───────── ج: الأنشطة المجتمعية والمناصب (20) ─────────

const ADMINISTRATIVE_POSITION_PARENT = "مناصب إدارية";

const calculateCommunityActivitySub = (activities) => {
  if (!Array.isArray(activities)) return 0;
  // درجة لكل نشاط له إثبات (أنشطة المناصب الإدارية بتتحسب في بند المناصب)
  const raw = activities.reduce((sum, entry) => {
    if (!entry || !hasProof(entry)) return sum;
    if (titlesOf(entry).includes(ADMINISTRATIVE_POSITION_PARENT)) return sum;
    return sum + (entry.count === undefined || entry.count === null ? 1 : Math.max(0, toNum(entry.count)));
  }, 0);
  return cap(raw, EVALUATION_LIMITS.communityActivity.communityActivitySub);
};

const calculateAdminPositionsScore = (entries, legacyTitles = []) => {
  const fromEntries = (Array.isArray(entries) ? entries : []).reduce((sum, entry) => {
    if (!entry || !hasProof(entry)) return sum;
    return sum + titlesOf(entry).reduce((s, t) => s + (ADMIN_POSITION_POINTS[t] || 0), 0);
  }, 0);
  // توافق مع الحقل القديم app.administrativePosition (بدون إثبات)
  const fromLegacy = legacyTitles.reduce((sum, t) => sum + (ADMIN_POSITION_POINTS[t] || 0), 0);
  return cap(fromEntries + fromLegacy, EVALUATION_LIMITS.communityActivity.administrativePositions);
};

// ───────── الحساب الكامل ─────────

const calculateGrades = (application) => {
  const app = application || {};
  const a = app.scientificActivity || {};
  const details = [];
  const scip = calculateScipScore(app);
  const sa = {
    awardsGrantsPatents: calculateAwardsGrantsPatents(a.awardsGrantsPatents),
    scientificBodyMembership: calculateBodyMembership(a.scientificBodyMembership),
    conferenceParticipation: calculateConferenceParticipation(a.conferenceParticipation),
    thesisSupervision: calculateThesisSupervision(a.thesisSupervision?.isSupervised),
    publishedWorks: calculatePublishedWorks(a.publishedWorks),
    reviewActivities: calculateReviewActivities(a.reviewActivities),
    fundedResearch: calculateFundedResearch(a.fundedResearch),
  };
  sa.total = cap(
    sa.awardsGrantsPatents +
      sa.scientificBodyMembership +
      sa.conferenceParticipation +
      sa.thesisSupervision +
      sa.publishedWorks +
      sa.reviewActivities +
      sa.fundedResearch,
    EVALUATION_LIMITS.scientificActivity.total,
  );
  const communityActivity = {
    communityActivitySub: calculateCommunityActivitySub(a.communityActivities),
    administrativePositions: calculateAdminPositionsScore(
      a.administrativePositions,
      titlesOf(app.administrativePosition),
    ),
  };
  communityActivity.total = cap(
    communityActivity.communityActivitySub + communityActivity.administrativePositions,
    EVALUATION_LIMITS.communityActivity.total,
  );
  const evaluation = {
    scipScore: scip,
    scientificActivity: sa,
    communityActivity,
    finalScore: cap(scip.total + sa.total + communityActivity.total, EVALUATION_LIMITS.finalScore),
  };

  details.push(
    { key: "scipScore.hindexScore", formula: `${HINDEX_POINTS} لكل مؤشر، بحد أقصى ${EVALUATION_LIMITS.scipScore.hindexScore} (لازم إثبات)`, score: scip.hindexScore, limit: EVALUATION_LIMITS.scipScore.hindexScore },
    { key: "scipScore.citationsScore", formula: `درجة لكل ${CITATIONS_PER_POINT} استشهاد كاملة، بحد أقصى ${EVALUATION_LIMITS.scipScore.citationsScore}`, score: scip.citationsScore, limit: EVALUATION_LIMITS.scipScore.citationsScore },
    { key: "scipScore.total", formula: "مجموع H-index والاستشهادات — بحد أقصى 40", score: scip.total, limit: EVALUATION_LIMITS.scipScore.total },
    { key: "scientificActivity.awardsGrantsPatents", formula: "عالمي 2، إقليمي 1، محلي 0.5 — بحد أقصى 5", score: sa.awardsGrantsPatents, limit: EVALUATION_LIMITS.scientificActivity.awardsGrantsPatents },
    { key: "scientificActivity.scientificBodyMembership", formula: "دولية/متخصصة 1، محلية 0.5 — بحد أقصى 5", score: sa.scientificBodyMembership, limit: EVALUATION_LIMITS.scientificActivity.scientificBodyMembership },
    { key: "scientificActivity.conferenceParticipation", formula: "دولي 1، محلي/تنظيم 0.5 — بحد أقصى 5", score: sa.conferenceParticipation, limit: EVALUATION_LIMITS.scientificActivity.conferenceParticipation },
    { key: "scientificActivity.thesisSupervision", formula: `درجة لكل ${THESES_PER_POINT} رسائل (درجة كاملة فقط) — بحد أقصى 5`, score: sa.thesisSupervision, limit: EVALUATION_LIMITS.scientificActivity.thesisSupervision },
    { key: "scientificActivity.publishedWorks", formula: "دولي 2، محلي 1، فصل/مراجعة 0.5 — بحد أقصى 5", score: sa.publishedWorks, limit: EVALUATION_LIMITS.scientificActivity.publishedWorks },
    { key: "scientificActivity.reviewActivities", formula: "0.5 لكل تحكيم (مجلة/رسالة/كتاب/لجان ترقيات) — بحد أقصى 5", score: sa.reviewActivities, limit: EVALUATION_LIMITS.scientificActivity.reviewActivities },
    { key: "scientificActivity.fundedResearch", formula: "باحث رئيسي 1.5، مختبر/مركز 2، مشارك 1، جامعة 0.5 — بحد أقصى 10", score: sa.fundedResearch, limit: EVALUATION_LIMITS.scientificActivity.fundedResearch },
    { key: "scientificActivity.total", formula: "مجموع بنود الأنشطة العلمية — بحد أقصى 40", score: sa.total, limit: EVALUATION_LIMITS.scientificActivity.total },
    { key: "communityActivity.communityActivitySub", formula: "درجة لكل نشاط له إثبات — بحد أقصى 15", score: communityActivity.communityActivitySub, limit: EVALUATION_LIMITS.communityActivity.communityActivitySub },
    { key: "communityActivity.administrativePositions", formula: "رئيس جامعة/نائب/مرموق 5، عميد/وكيل 4، رئيس قسم/مدير برنامج 3 — بحد أقصى 5", score: communityActivity.administrativePositions, limit: EVALUATION_LIMITS.communityActivity.administrativePositions },
    { key: "communityActivity.total", formula: "أنشطة (15) + مناصب (5) — بحد أقصى 20", score: communityActivity.total, limit: EVALUATION_LIMITS.communityActivity.total },
    { key: "finalScore", formula: "النشر (40) + الأنشطة العلمية (40) + الأنشطة المجتمعية (20) — بحد أقصى 100", score: evaluation.finalScore, limit: EVALUATION_LIMITS.finalScore },
  );

  return { evaluation, scoreDetails: details, researchScores: [] };
};

const upsertSuggestedGrades = async (application) => {
  const Grades = require("../../../models/appreciation/general/grades");
  const { evaluation, scoreDetails } = calculateGrades(application);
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

const SCORE_INFO = {
  "scipScore.hindexScore": {
    label: "النشر العلمي — مؤشر هيرش (H-index)",
    hint: `درجة لكل مؤشر، بحد أقصى ${EVALUATION_LIMITS.scipScore.hindexScore}`,
  },
  "scipScore.citationsScore": {
    label: "النشر العلمي — الاستشهادات",
    hint: `درجة لكل ${CITATIONS_PER_POINT} استشهاد كاملة، بحد أقصى ${EVALUATION_LIMITS.scipScore.citationsScore}`,
  },
  "scipScore.total": {
    label: "النشر العلمي — الإجمالي",
    hint: `مجموع H-index والاستشهادات، بحد أقصى ${EVALUATION_LIMITS.scipScore.total}`,
  },
  "scientificActivity.awardsGrantsPatents": {
    label: "الجوائز والمنح وبراءات الاختراع",
    hint: `حسب النطاق (عالمي 2/إقليمي 1/محلي 0.5)، بحد أقصى ${EVALUATION_LIMITS.scientificActivity.awardsGrantsPatents}`,
  },
  "scientificActivity.scientificBodyMembership": {
    label: "العضوية في الهيئات العلمية",
    hint: `دولية/متخصصة 1، محلية 0.5، بحد أقصى ${EVALUATION_LIMITS.scientificActivity.scientificBodyMembership}`,
  },
  "scientificActivity.conferenceParticipation": {
    label: "المشاركة في المؤتمرات",
    hint: `دولي 1، محلي/تنظيم 0.5، بحد أقصى ${EVALUATION_LIMITS.scientificActivity.conferenceParticipation}`,
  },
  "scientificActivity.thesisSupervision": {
    label: "الإشراف على الرسائل",
    hint: `درجة لكل ${THESES_PER_POINT} رسائل (درجة كاملة فقط)، بحد أقصى ${EVALUATION_LIMITS.scientificActivity.thesisSupervision}`,
  },
  "scientificActivity.publishedWorks": {
    label: "المؤلفات العلمية",
    hint: `دولي 2، محلي 1، فصل/مراجعة 0.5، بحد أقصى ${EVALUATION_LIMITS.scientificActivity.publishedWorks}`,
  },
  "scientificActivity.reviewActivities": {
    label: "أنشطة التحكيم والمراجعة",
    hint: `0.5 لكل تحكيم (مجلة/رسالة/كتاب/لجان ترقيات)، بحد أقصى ${EVALUATION_LIMITS.scientificActivity.reviewActivities}`,
  },
  "scientificActivity.fundedResearch": {
    label: "المشروعات البحثية الممولة",
    hint: `باحث رئيسي 1.5، مختبر/مركز 2، مشارك 1، جامعة 0.5، بحد أقصى ${EVALUATION_LIMITS.scientificActivity.fundedResearch}`,
  },
  "scientificActivity.total": {
    label: "إجمالي الأنشطة العلمية",
    hint: `مجموع البنود، بحد أقصى ${EVALUATION_LIMITS.scientificActivity.total}`,
  },
  "communityActivity.communityActivitySub": {
    label: "الأنشطة المجتمعية",
    hint: `درجة لكل نشاط له إثبات، بحد أقصى ${EVALUATION_LIMITS.communityActivity.communityActivitySub}`,
  },
  "communityActivity.administrativePositions": {
    label: "المناصب الإدارية",
    hint: "رئيس جامعة/نائب/مرموق 5، عميد/وكيل 4، رئيس قسم/مدير برنامج 3 — بحد أقصى 5",
  },
  "communityActivity.total": {
    label: "إجمالي الأنشطة المجتمعية والمناصب",
    hint: `بحد أقصى ${EVALUATION_LIMITS.communityActivity.total}`,
  },
  finalScore: {
    label: "الدرجة النهائية",
    hint: `النشر + الأنشطة العلمية + الأنشطة المجتمعية، بحد أقصى ${EVALUATION_LIMITS.finalScore}`,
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

module.exports = {
  EVALUATION_LIMITS,
  ADMIN_POSITION_POINTS,
  calculateGrades,
  upsertSuggestedGrades,
  decorateScoreDetails,
};
