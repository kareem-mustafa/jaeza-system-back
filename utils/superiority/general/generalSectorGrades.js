// مصدر الحقيقة الوحيد لأوزان تقييم القطاع العام (جائزة التفوق - العلوم) ودالة الحساب.
// الأوزان هنا مطابقة لاستمارة تقييم نيل جائزة الجامعة للتفوق (في مجال العلوم).
// أي تغيير في الأوزان يتم هنا فقط، والموديل والفاليديشن بيستوردوا منه.

const {
  getEffectiveStatus,
  ENTRY_STATUS,
} = require("../../effectiveStatus");

const EVALUATION_LIMITS = {
  // أ) النشر العلمي الدولي (35)
  scipScore: { total: 35, citationsScore: 15, hindexScore: 20 },
  // ب) التقييم العلمي للبحوث الدولية (30) — 6 أبحاث: 6×4 للـ Quartile + 6×1 للدور
  internationalResearchEvaluationScore: {
    total: 30,
    researchRoleScore: 6,
    quartileScore: 24,
  },
  // ج) النشاط العلمي (35)
  scientificActivity: {
    total: 35,
    awardsGrantsPatents: 6,
    scientificBodyMembership: 4,
    conferenceParticipation: 4,
    thesisSupervision: 4,
    publishedWorks: 3,
    reviewActivities: 3,
    fundedResearch: 6,
    communityActivities: 5,
  },
  finalScore: 100,
};

/* ---------- ثوابت الاستمارة ---------- */

// درجة لكل H-index واحد (بحد أقصى 20) — موقع Scopus
const HINDEX_POINTS = 1;
// درجة لكل 50 استشهاد كاملة (بحد أقصى 15) — موقع Scopus
const CITATIONS_PER_POINT = 50;

// Quartile في Web of Science: Q1=4, Q2=3, Q3=2, Q4=1
const QUARTILE_POINTS = { q1: 4, q2: 3, q3: 2, q4: 1, other: 0 };

// نصف درجة لو الباحث الأول، ونصف درجة لو باحث مراسل، ولا شيء خلاف ذلك
const RESEARCH_ROLES = ["باحث اول", "باحث مراسل"];
const RESEARCH_ROLE_POINTS = 0.5;

// درجة لكل 3 رسائل ماجستير أو دكتوراه (درجة كاملة فقط)
const THESES_PER_POINT = 3;

const PUBLISHED_WORK_POINTS = {
  international: 2, // كتاب منشور دولي
  local: 1, // كتاب منشور محلي
  chapter: 0.5, // فصل في كتاب
  review: 0.5, // بحث مرجعي Review
};

/* ---------- أدوات مساعدة ---------- */

const toNum = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const round2 = (v) => Math.round(v * 100) / 100;
const cap = (v, max) => Math.min(max, Math.max(0, round2(v)));

// العنصر بيتحسب بس لو عنده إثبات مرفوع (pdf / صورة سكرين شوت)
const hasProof = (item) => !!item && (!!item.pdf || !!item.image);

// عنصر itemFlag بيتحسب بس لو active وعنده إثبات.
// لو العدد مش مبعوت بنعتبره 1، ولو مبعوت (حتى 0) بنحترمه.
const itemCount = (item) => {
  if (!item || item.active !== true || !hasProof(item)) return 0;
  if (item.count === undefined || item.count === null) return 1;
  return Math.max(0, toNum(item.count));
};

// عنصر بحث بيتحسب بس لو حالته الفعلية "مقبول"؛ المعلّق والمرفوض بيتستبعدوا
// (بنستخدم getEffectiveStatus عشان نتيجة التظلم تاخد الأولوية، ولو الحالة الفعلية فاضية بترجع للحالة الأصلية).
const isApprovedEntry = (entry) =>
  getEffectiveStatus(entry) === ENTRY_STATUS.APPROVED;

const calculateGrades = (application) => {
  const app = application || {};
  const activity = app.scientificActivity || {};
  const details = [];
  const score = {
    scipScore: {},
    internationalResearchEvaluationScore: {},
    scientificActivity: {},
  };

  /* ============ أ) النشر العلمي الدولي ============ */
  // لازم سكرين شوت إثبات (Scopus) عشان hIndex/citations تتحسب.
  const publishing = app.internationalPublishing;
  const publishingHasProof = hasProof(publishing);
  const hIndex = toNum(publishing?.hIndex);
  const citations = toNum(publishing?.citations);
  const citationUnits = Math.floor(citations / CITATIONS_PER_POINT);

  const hindexScore = publishingHasProof
    ? cap(hIndex * HINDEX_POINTS, EVALUATION_LIMITS.scipScore.hindexScore)
    : 0;
  const citationsScore = publishingHasProof
    ? cap(citationUnits, EVALUATION_LIMITS.scipScore.citationsScore)
    : 0;
  score.scipScore = { hindexScore, citationsScore };
  score.scipScore.total = cap(
    hindexScore + citationsScore,
    EVALUATION_LIMITS.scipScore.total,
  );
  details.push({
    key: "scipScore.hindexScore",
    formula: "1 point per h-index (max 20)",
    quantity: hIndex,
    pointsPerItem: HINDEX_POINTS,
    proof: publishingHasProof,
    score: hindexScore,
    limit: EVALUATION_LIMITS.scipScore.hindexScore,
  });
  details.push({
    key: "scipScore.citationsScore",
    formula: "1 point per 50 full citations (max 15)",
    quantity: citationUnits,
    pointsPerItem: 1,
    proof: publishingHasProof,
    score: citationsScore,
    limit: EVALUATION_LIMITS.scipScore.citationsScore,
  });
  details.push({
    key: "scipScore.total",
    formula: "hindexScore + citationsScore",
    score: score.scipScore.total,
    limit: EVALUATION_LIMITS.scipScore.total,
  });

  /* ============ ب) التقييم العلمي للبحوث الدولية (الأبحاث المقبولة فقط) ============ */
  const counted = (app.internationalResearchEvaluation || []).filter(
    isApprovedEntry,
  );

  // 1) Quartile في WOS فقط (زي الاستمارة): Q1=4; Q2=3; Q3=2; Q4=1
  const quartileScore = cap(
    counted.reduce((sum, entry) => {
      const wos = entry.wosClassification;
      if (!wos?.active || !wos.wosQuartile) return sum;
      return sum + (QUARTILE_POINTS[wos.wosQuartile] ?? 0);
    }, 0),
    EVALUATION_LIMITS.internationalResearchEvaluationScore.quartileScore,
  );

  // 2) دور الباحث: نصف درجة للباحث الأول / المراسل
  const researchRoleScore = cap(
    counted.reduce(
      (sum, entry) =>
        sum +
        (RESEARCH_ROLES.includes(entry.journalRole) ? RESEARCH_ROLE_POINTS : 0),
      0,
    ),
    EVALUATION_LIMITS.internationalResearchEvaluationScore.researchRoleScore,
  );

  score.internationalResearchEvaluationScore = {
    researchRoleScore,
    quartileScore,
  };
  score.internationalResearchEvaluationScore.total = cap(
    researchRoleScore + quartileScore,
    EVALUATION_LIMITS.internationalResearchEvaluationScore.total,
  );
  details.push({
    key: "internationalResearchEvaluationScore.quartileScore",
    formula: "WOS quartile only: q1=4, q2=3, q3=2, q4=1, other=0 (approved researches only)",
    quantity: counted.length,
    score: quartileScore,
    limit: EVALUATION_LIMITS.internationalResearchEvaluationScore.quartileScore,
  });
  details.push({
    key: "internationalResearchEvaluationScore.researchRoleScore",
    formula: "0.5 per first/corresponding author (approved researches only)",
    quantity: counted.length,
    score: researchRoleScore,
    limit:
      EVALUATION_LIMITS.internationalResearchEvaluationScore.researchRoleScore,
  });
  details.push({
    key: "internationalResearchEvaluationScore.total",
    formula: "researchRoleScore + quartileScore",
    score: score.internationalResearchEvaluationScore.total,
    limit: EVALUATION_LIMITS.internationalResearchEvaluationScore.total,
  });

  /* ============ ج) النشاط العلمي ============ */
  const L = EVALUATION_LIMITS.scientificActivity;
  const sa = score.scientificActivity;

  // 1) الجوائز والمنح وبراءات الاختراع: عالمي=2، إقليمي=1، محلي=0.5 (جوائز فقط)
  const agp = activity.awardsGrantsPatents || {};
  sa.awardsGrantsPatents = cap(
    2 *
      (itemCount(agp.isGlobal?.award) +
        itemCount(agp.isGlobal?.grants) +
        itemCount(agp.isGlobal?.patents)) +
      (itemCount(agp.isRegional?.award) + itemCount(agp.isRegional?.grants)) +
      0.5 * itemCount(agp.isLocal?.award),
    L.awardsGrantsPatents,
  );
  details.push({
    key: "scientificActivity.awardsGrantsPatents",
    formula: "global=2, regional=1, local=0.5",
    score: sa.awardsGrantsPatents,
    limit: L.awardsGrantsPatents,
  });

  // 2) هيئات النشر الدولية / الجمعيات العلمية: تحرير دولية=1، جمعية متخصصة=1، تحرير محلية=0.5
  const sbm = activity.scientificBodyMembership || {};
  sa.scientificBodyMembership = cap(
    itemCount(sbm.isInternational) +
      itemCount(sbm.isSpecial) +
      0.5 * itemCount(sbm.isLocal),
    L.scientificBodyMembership,
  );
  details.push({
    key: "scientificActivity.scientificBodyMembership",
    formula: "international editorial board=1, specialized society=1, local editorial board=0.5",
    score: sa.scientificBodyMembership,
    limit: L.scientificBodyMembership,
  });

  // 3) المؤتمرات وورش العمل: دولي=1، محلي=0.5، تنظيم/رئاسة جلسات=0.5
  const conf = activity.conferenceParticipation || {};
  sa.conferenceParticipation = cap(
    itemCount(conf.isInternationalConference) +
      0.5 * itemCount(conf.isLocalConference) +
      0.5 * itemCount(conf.isParticipatingConference),
    L.conferenceParticipation,
  );
  details.push({
    key: "scientificActivity.conferenceParticipation",
    formula: "intl conference=1, local=0.5, organizing/chairing=0.5",
    score: sa.conferenceParticipation,
    limit: L.conferenceParticipation,
  });

  // 4) الإشراف على الرسائل: درجة لكل 3 رسائل (درجة كاملة فقط)
  const supervised = itemCount(activity.thesisSupervision?.isSupervised);
  sa.thesisSupervision = cap(
    Math.floor(supervised / THESES_PER_POINT),
    L.thesisSupervision,
  );
  details.push({
    key: "scientificActivity.thesisSupervision",
    formula: "1 point per 3 theses (full points only)",
    quantity: supervised,
    score: sa.thesisSupervision,
    limit: L.thesisSupervision,
  });

  // 5) المؤلفات: دولي=2، محلي=1، فصل=0.5، Review=0.5
  sa.publishedWorks = cap(
    (activity.publishedWorks || []).reduce(
      (sum, work) => sum + (hasProof(work) ? PUBLISHED_WORK_POINTS[work.scope] ?? 0 : 0),
      0,
    ),
    L.publishedWorks,
  );
  details.push({
    key: "scientificActivity.publishedWorks",
    formula: "international=2, local=1, chapter=0.5, review=0.5",
    score: sa.publishedWorks,
    limit: L.publishedWorks,
  });

  // 6) التحكيم: نصف درجة لكل مجلة دولية / رسالة / كتاب
  const rev = activity.reviewActivities || {};
  sa.reviewActivities = cap(
    0.5 *
      (itemCount(rev.isInternational) +
        itemCount(rev.isThesis) +
        itemCount(rev.isBook)),
    L.reviewActivities,
  );
  details.push({
    key: "scientificActivity.reviewActivities",
    formula: "0.5 per journal/thesis/book review",
    pointsPerItem: 0.5,
    score: sa.reviewActivities,
    limit: L.reviewActivities,
  });

  // 7) المشروعات الممولة: باحث رئيسي=1، مشارك=0.5، معمل/مركز=2
  const fr = activity.fundedResearch || {};
  sa.fundedResearch = cap(
    itemCount(fr.isMain) +
      0.5 * itemCount(fr.isParticipant) +
      2 * itemCount(fr.isCenterOrLab),
    L.fundedResearch,
  );
  details.push({
    key: "scientificActivity.fundedResearch",
    formula: "principal investigator=1, participant=0.5, lab/center=2",
    score: sa.fundedResearch,
    limit: L.fundedResearch,
  });

  // 8) الأنشطة المجتمعية: درجة لكل نشاط (لو العدد مش مبعوت = 1)
  sa.communityActivities = cap(
    (activity.communityActivities || []).reduce((sum, item) => {
      if (!hasProof(item)) return sum;
      const count = item.count === undefined || item.count === null ? 1 : toNum(item.count);
      return sum + Math.max(0, count);
    }, 0),
    L.communityActivities,
  );
  details.push({
    key: "scientificActivity.communityActivities",
    formula: "1 point per activity",
    pointsPerItem: 1,
    score: sa.communityActivities,
    limit: L.communityActivities,
  });

  sa.total = cap(
    sa.awardsGrantsPatents +
      sa.scientificBodyMembership +
      sa.conferenceParticipation +
      sa.thesisSupervision +
      sa.publishedWorks +
      sa.reviewActivities +
      sa.fundedResearch +
      sa.communityActivities,
    L.total,
  );
  details.push({
    key: "scientificActivity.total",
    formula: "sum of all scientific activity items",
    score: sa.total,
    limit: L.total,
  });

  /* ============ الإجمالي ============ */
  score.finalScore = cap(
    score.scipScore.total +
      score.internationalResearchEvaluationScore.total +
      sa.total,
    EVALUATION_LIMITS.finalScore,
  );
  details.push({
    key: "finalScore",
    formula: "scipScore + internationalResearchEvaluationScore + scientificActivity",
    score: score.finalScore,
    limit: EVALUATION_LIMITS.finalScore,
  });

  return { evaluation: score, scoreDetails: details };
};

// حساب الدرجات المقترحة من الطلب + حفظها في مستند Grades (upsert واحد).
// مستند Grades بيستورد calculateGrades من نفس الملف، فبنعمل require داخل الدالة
// لتجنّب الاعتماد الدائري.
const upsertSuggestedGrades = async (application) => {
  const Grades = require("../../../models/superiority/general/grades");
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

module.exports = { EVALUATION_LIMITS, calculateGrades, upsertSuggestedGrades };