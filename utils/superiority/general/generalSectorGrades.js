// مصدر الحقيقة الوحيد لأوزان تقييم القطاع العام (جائزة التفوق - العلوم) ودالة الحساب.
// الأوزان هنا مطابقة لاستمارة تقييم نيل جائزة الجامعة للتفوق (في مجال العلوم).
// أي تغيير في الأوزان يتم هنا فقط، والموديل والفاليديشن يستوردانه.

// أقصى الدرجات: المصدر في ملف مستقل كي يقدر `config/formRules.js` (الذي يُرسل
// كـmetadata للواجهة الأمامية) أن يقرأها من دون أن يسحب موديلات Mongoose.
const { EVALUATION_LIMITS } = require("./evaluationLimits");

// درجة لكل H-index واحد (بحد أقصى 20) — موقع Scopus
const HINDEX_POINTS = 1;
// درجة لكل 50 استشهاد كاملة (بحد أقصى 15) — موقع Scopus
const CITATIONS_PER_POINT = 50;

// Quartile في Web of Science: Q1=4, Q2=3, Q3=2, Q4=1
const QUARTILE_POINTS = { q1: 4, q2: 3, q3: 2, q4: 1, other: 0 };

// نصف درجة لو الباحث الأول، ونصف درجة لو باحث مراسل، ولا شيء خلاف ذلك
const RESEARCH_ROLES = ["باحث اول", "باحث مراسل"];
const RESEARCH_ROLE_POINTS = 0.5;

// أقصى درجة لكل بحث على حدة (تُستخدم في التحقق من researchScores)
const RESEARCH_SCORE_LIMITS = { quartileScore: 4, researcherRoleScore: 0.5 };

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

// لا يُحتسب العنصر إلا إذا كان له إثبات مرفوع (pdf / صورة سكرين شوت)
const hasProof = (item) => !!item && (!!item.pdf || !!item.image);

// لا يُحتسب عنصر itemFlag إلا إذا كان active وله إثبات.
// إذا لم يُرسل العدد نعتبره 1، وإذا أُرسل (حتى 0) نحترمه.
const itemCount = (item) => {
  if (!item || item.active !== true || !hasProof(item)) return 0;
  if (item.count === undefined || item.count === null) return 1;
  return Math.max(0, toNum(item.count));
};

const calculateGrades = (application) => {
  const app = application || {};
  const activity = app.scientificActivity || {};
  const details = [];
  const score = {
    scipScore: {},
    internationalResearchEvaluationScore: {},
    scientificActivity: {},
  };

  // مطلوب إثبات بسكرين شوت (Scopus) ليُحسب hIndex/citations.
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

  const entries = app.internationalResearchEvaluation || [];

  // تفصيل الدرجة لكل بحث (يُعاد في القراءات ويُستخدم لحساب الإجمالي)
  const researchScores = entries.map((entry) => ({
    researchId: entry?._id,
    quartileScore:
      entry?.wosClassification?.active
        ? (QUARTILE_POINTS[entry.wosClassification.wosQuartile] ?? 0)
        : 0,
    researcherRoleScore: RESEARCH_ROLES.includes(entry?.journalRole)
      ? RESEARCH_ROLE_POINTS
      : 0,
  }));

  // 1) Quartile في WOS فقط (كما في الاستمارة): Q1=4; Q2=3; Q3=2; Q4=1
  const quartileScore = cap(
    researchScores.reduce((sum, item) => sum + item.quartileScore, 0),
    EVALUATION_LIMITS.internationalResearchEvaluationScore.quartileScore,
  );

  // 2) دور الباحث: نصف درجة للباحث الأول / المراسل
  const researchRoleScore = cap(
    researchScores.reduce((sum, item) => sum + item.researcherRoleScore, 0),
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
    formula: "WOS quartile only: q1=4, q2=3, q3=2, q4=1, other=0",
    quantity: entries.length,
    score: quartileScore,
    limit: EVALUATION_LIMITS.internationalResearchEvaluationScore.quartileScore,
  });
  details.push({
    key: "internationalResearchEvaluationScore.researchRoleScore",
    formula: "0.5 per first/corresponding author",
    quantity: entries.length,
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

  // 8) الأنشطة المجتمعية: درجة لكل نشاط له ملف تأكيد (بحد أقصى 5)
  sa.communityActivities = cap(
    (activity.communityActivities || []).reduce(
      (sum, item) => sum + (hasProof(item) ? 1 : 0),
      0,
    ),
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

  return { evaluation: score, scoreDetails: details, researchScores };
};

// يتحقق من researchScores القادمة من المحكّم: يحتفظ بدرجات الأبحاث التابعة للطلب فقط،
// ويقصّ كل بحث على حدوده، ثم يجمع الإجماليات مقصوصة على حدود القسم.
const normalizeResearchScores = (input, application) => {
  if (!Array.isArray(input) || input.length === 0) return null;

  const validIds = new Set(
    (application?.internationalResearchEvaluation || []).map((entry) =>
      String(entry?._id),
    ),
  );
  const researchScores = input
    .filter((item) => item && validIds.has(String(item.researchId)))
    .map((item) => {
      const note =
        typeof item.note === "string" ? item.note.trim().slice(0, 1000) : "";
      return {
        researchId: item.researchId,
        quartileScore: cap(
          toNum(item.quartileScore),
          RESEARCH_SCORE_LIMITS.quartileScore,
        ),
        researcherRoleScore: cap(
          toNum(item.researcherRoleScore),
          RESEARCH_SCORE_LIMITS.researcherRoleScore,
        ),
        ...(note ? { note } : {}),
      };
    });

  return {
    researchScores,
    quartileScore: cap(
      researchScores.reduce((sum, item) => sum + item.quartileScore, 0),
      EVALUATION_LIMITS.internationalResearchEvaluationScore.quartileScore,
    ),
    researchRoleScore: cap(
      researchScores.reduce((sum, item) => sum + item.researcherRoleScore, 0),
      EVALUATION_LIMITS.internationalResearchEvaluationScore.researchRoleScore,
    ),
  };
};

// حساب الدرجات المقترحة من الطلب + حفظها في مستند Grades (upsert واحد).
// مستند Grades يستورد calculateGrades من الملف نفسه، فننفّذ require داخل الدالة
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

const SCORE_INFO = {
  "scipScore.hindexScore": {
    label: "درجة مؤشر هيرش (H-index)",
    hint: `${HINDEX_POINTS} لكل مؤشر، بحد أقصى ${EVALUATION_LIMITS.scipScore.hindexScore}`,
  },
  "scipScore.citationsScore": {
    label: "درجة الاقتباسات",
    hint: `درجة لكل ${CITATIONS_PER_POINT} استشهاد كامل، بحد أقصى ${EVALUATION_LIMITS.scipScore.citationsScore}`,
  },
  "scipScore.total": {
    label: "إجمالي النشر العلمي الدولي",
    hint: `مجموع h-index والاقتباسات، بحد أقصى ${EVALUATION_LIMITS.scipScore.total}`,
  },
  "internationalResearchEvaluationScore.quartileScore": {
    label: "درجة الربع (Quartile)",
    hint: `تصنيف Web of Science: q1=${QUARTILE_POINTS.q1}، q2=${QUARTILE_POINTS.q2}، q3=${QUARTILE_POINTS.q3}، q4=${QUARTILE_POINTS.q4}، بحد أقصى ${EVALUATION_LIMITS.internationalResearchEvaluationScore.quartileScore}`,
  },
  "internationalResearchEvaluationScore.researchRoleScore": {
    label: "درجة دور الباحث",
    hint: `${RESEARCH_ROLE_POINTS} لكل باحث أول أو مراسل، بحد أقصى ${EVALUATION_LIMITS.internationalResearchEvaluationScore.researchRoleScore}`,
  },
  "internationalResearchEvaluationScore.total": {
    label: "إجمالي التقييم العلمي للبحوث الدولية",
    hint: `مجموع دور الباحث والربع، بحد أقصى ${EVALUATION_LIMITS.internationalResearchEvaluationScore.total}`,
  },
  "scientificActivity.awardsGrantsPatents": {
    label: "الجوائز والمنح وبراءات الاختراع",
    hint: `حسب النطاق (عالمي/إقليمي/محلي)، بحد أقصى ${EVALUATION_LIMITS.scientificActivity.awardsGrantsPatents}`,
  },
  "scientificActivity.scientificBodyMembership": {
    label: "العضوية في الهيئات العلمية",
    hint: `هيئات التحرير الدولية والمحلية والجمعيات المتخصصة، بحد أقصى ${EVALUATION_LIMITS.scientificActivity.scientificBodyMembership}`,
  },
  "scientificActivity.conferenceParticipation": {
    label: "المشاركة في المؤتمرات",
    hint: `مؤتمرات دولية ومحلية وتنظيم الجلسات، بحد أقصى ${EVALUATION_LIMITS.scientificActivity.conferenceParticipation}`,
  },
  "scientificActivity.thesisSupervision": {
    label: "الإشراف على الرسائل",
    hint: `درجة لكل ${THESES_PER_POINT} رسائل (درجة كاملة فقط)، بحد أقصى ${EVALUATION_LIMITS.scientificActivity.thesisSupervision}`,
  },
  "scientificActivity.publishedWorks": {
    label: "المؤلفات العلمية",
    hint: `حسب نوع المؤلف (دولي/محلي/فصل/مراجعة)، بحد أقصى ${EVALUATION_LIMITS.scientificActivity.publishedWorks}`,
  },
  "scientificActivity.reviewActivities": {
    label: "أنشطة التحكيم والمراجعة",
    hint: `مجلات دولية ورسائل وكتب، بحد أقصى ${EVALUATION_LIMITS.scientificActivity.reviewActivities}`,
  },
  "scientificActivity.fundedResearch": {
    label: "الأبحاث الممولة",
    hint: `باحث رئيسي ومشارك ومعامل ومراكز، بحد أقصى ${EVALUATION_LIMITS.scientificActivity.fundedResearch}`,
  },
  "scientificActivity.communityActivities": {
    label: "الأنشطة المجتمعية",
    hint: `درجة لكل نشاط، بحد أقصى ${EVALUATION_LIMITS.scientificActivity.communityActivities}`,
  },
  "scientificActivity.total": {
    label: "إجمالي النشاط العلمي",
    hint: `مجموع كل بنود النشاط العلمي، بحد أقصى ${EVALUATION_LIMITS.scientificActivity.total}`,
  },
  finalScore: {
    label: "الدرجة النهائية",
    hint: `مجموع كل الأقسام، بحد أقصى ${EVALUATION_LIMITS.finalScore}`,
  },
};

const QUARTILE_KEYS = Object.keys(QUARTILE_POINTS);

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

module.exports = {
  EVALUATION_LIMITS,
  RESEARCH_SCORE_LIMITS,
  calculateGrades,
  normalizeResearchScores,
  upsertSuggestedGrades,
  decorateScoreDetails,
};