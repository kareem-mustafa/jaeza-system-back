// مصدر الحقيقة الوحيد لأوزان تقييم القطاع العام (جائزة الجامعة التشجيعية - العلوم)
// ودالة الحساب. الأوزان مطابقة لاستمارة تقييم نيل جائزة الجامعة التشجيعية في العلوم.
// أي تغيير في الأوزان يتم هنا فقط، والموديل والفاليديشن يستوردانه.

// أقصى الدرجات: المصدر في ملف مستقل كي يقدر `config/formRules.js` (الذي يُرسل
// كـmetadata للواجهة الأمامية) أن يقرأها من دون أن يسحب موديلات Mongoose.
const {
  EVALUATION_LIMITS,
  RECENT_YEARS_WINDOW,
  isWithinRecentWindow,
  submissionDateOf,
} = require("./evaluationLimits");

// درجة ونصف لكل H-index واحد (بحد أقصى 20) — موقع Scopus
const HINDEX_POINTS = 1.5;
// درجة واحدة لكل 25 استشهادًا كاملًا (بحد أقصى 15) — موقع Scopus
const CITATIONS_PER_POINT = 25;

// Quartile في Web of Science: Q1=6, Q2=5, Q3=4, Q4=3
const QUARTILE_POINTS = { q1: 6, q2: 5, q3: 4, q4: 3, other: 0 };

/*
 * دور الباحث: نصف درجة للباحث الأول + نصف درجة للباحث المراسل، ويُجمعان
 * لنفس البحث (بحد أقصى درجة واحدة لكل بحث) — كما في استمارة التشجيعية.
 */
const FIRST_AUTHOR_ROLE = "باحث اول";
const CORRESPONDING_AUTHOR_ROLE = "باحث مراسل";
const ROLE_POINTS = 0.5;
const MAX_ROLE_POINTS_PER_RESEARCH = 1;

// أقصى درجة لكل بحث على حدة (تُستخدم في التحقق من researchScores)
const RESEARCH_SCORE_LIMITS = { quartileScore: 6, researcherRoleScore: 1 };

/* أدوار البحث: researcherRoles (شكل جديد) ثم الأعلام ثم journalRole (الشكل القديم) */
const rolesOf = (entry) => {
  if (Array.isArray(entry?.researcherRoles) && entry.researcherRoles.length > 0) {
    return entry.researcherRoles;
  }
  const roles = [];
  if (entry?.journalRole) roles.push(entry.journalRole);
  if (entry?.isFirstAuthor === true) roles.push(FIRST_AUTHOR_ROLE);
  if (entry?.isCorrespondingAuthor === true) roles.push(CORRESPONDING_AUTHOR_ROLE);
  return roles;
};

const researchRolePoints = (entry) => {
  const roles = rolesOf(entry);
  const points =
    (roles.includes(FIRST_AUTHOR_ROLE) ? ROLE_POINTS : 0) +
    (roles.includes(CORRESPONDING_AUTHOR_ROLE) ? ROLE_POINTS : 0);
  return Math.min(MAX_ROLE_POINTS_PER_RESEARCH, points);
};

// درجة لكل رسالتين ماجستير أو دكتوراه (درجة كاملة فقط)
const THESES_PER_POINT = 2;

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

/*
 * الأنشطة الأكاديمية يمكن أن تصل مباشرة على `scientificActivity`
 * أو مجمّعة داخل `scientificActivity.academicActivities` (شكل الاستمارة).
 * نقرأ الشكلين للحفاظ على توافق الطلبات القديمة.
 */
const activityOf = (activity, name) =>
  activity?.[name] ?? activity?.academicActivities?.[name];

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
    formula: "1.5 points per h-index (max 20)",
    quantity: hIndex,
    pointsPerItem: HINDEX_POINTS,
    proof: publishingHasProof,
    score: hindexScore,
    limit: EVALUATION_LIMITS.scipScore.hindexScore,
  });
  details.push({
    key: "scipScore.citationsScore",
    formula: "1 point per 25 full citations (max 15)",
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

  /*
   * نافذة آخر 5 سنوات: المرجع تاريخ تقديم الطلب (أو createdAt للمسودة).
   * الأبحاث خارج النافذة أو بلا تاريخ نشر لا تُحتسب في Quartile ولا في دور الباحث.
   */
  const referenceDate = submissionDateOf(app);
  const recentEntries = entries.filter((entry) =>
    isWithinRecentWindow(entry?.publishDate, referenceDate),
  );
  const excludedByWindow = entries.length - recentEntries.length;

  // تفصيل الدرجة لكل بحث (خارج نافذة الخمس سنوات يُسجّل صفرًا)
  const researchScores = entries.map((entry) => {
    const inWindow = isWithinRecentWindow(entry?.publishDate, referenceDate);
    const wos = entry?.wosClassification;
    return {
      researchId: entry?._id,
      quartileScore:
        inWindow && wos?.active
          ? (QUARTILE_POINTS[wos.wosQuartile] ?? 0)
          : 0,
      researcherRoleScore: inWindow ? researchRolePoints(entry) : 0,
    };
  });

  // 1) Quartile في WOS فقط (كما في الاستمارة): Q1=6; Q2=5; Q3=4; Q4=3
  const quartileScore = cap(
    researchScores.reduce((sum, item) => sum + item.quartileScore, 0),
    EVALUATION_LIMITS.internationalResearchEvaluationScore.quartileScore,
  );

  // 2) دور الباحث: 0.5 باحث أول + 0.5 باحث مراسل لنفس البحث (بحد أقصى 1 لكل بحث)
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
    formula: "WOS quartile only: q1=6, q2=5, q3=4, q4=3, other=0 (last 5 years)",
    quantity: recentEntries.length,
    excludedByWindow,
    windowYears: RECENT_YEARS_WINDOW,
    score: quartileScore,
    limit: EVALUATION_LIMITS.internationalResearchEvaluationScore.quartileScore,
  });
  details.push({
    key: "internationalResearchEvaluationScore.researchRoleScore",
    formula:
      "0.5 first author + 0.5 corresponding author (max 1 per research, last 5 years)",
    quantity: recentEntries.length,
    excludedByWindow,
    windowYears: RECENT_YEARS_WINDOW,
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

  // 2) هيئات النشر الدولية / الجمعيات العلمية: تحرير دولية=1، جمعية متخصصة=0.5، تحرير محلية=0.5
  const sbm = activity.scientificBodyMembership || {};
  sa.scientificBodyMembership = cap(
    itemCount(sbm.isInternational) +
      0.5 * itemCount(sbm.isSpecial) +
      0.5 * itemCount(sbm.isLocal),
    L.scientificBodyMembership,
  );
  details.push({
    key: "scientificActivity.scientificBodyMembership",
    formula: "international editorial board=1, specialized society=0.5, local editorial board=0.5",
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

  // 4) الأنشطة الأكاديمية (إشراف + مؤلفات + تحكيم):
  //    الإشراف: درجة لكل رسالتين (درجة كاملة فقط)
  //    المؤلفات: دولي=2، محلي=1، فصل=0.5، Review=0.5
  //    التحكيم: نصف درجة لكل مجلة دولية
  const supervised = itemCount(activityOf(activity, "thesisSupervision")?.isSupervised);
  const publishedWorks = activityOf(activity, "publishedWorks");
  const review = activityOf(activity, "reviewActivities") || {};
  const publishedWorksScore = (Array.isArray(publishedWorks) ? publishedWorks : []).reduce(
    (sum, work) =>
      sum + (hasProof(work) ? PUBLISHED_WORK_POINTS[work.scope] ?? 0 : 0),
    0,
  );
  const thesisScore = Math.floor(supervised / THESES_PER_POINT);
  const reviewScore = 0.5 * itemCount(review.isInternational);
  sa.academicActivities = cap(
    thesisScore + publishedWorksScore + reviewScore,
    L.academicActivities,
  );
  details.push({
    key: "scientificActivity.academicActivities",
    formula:
      "1 per 2 theses + published work (intl=2, local=1, chapter/review=0.5) + 0.5 per international journal review",
    quantity: supervised,
    score: sa.academicActivities,
    limit: L.academicActivities,
  });

  // 5) المشروعات الممولة: باحث رئيسي=1، مشارك=0.5، معمل/مركز=1
  const fr = activity.fundedResearch || {};
  sa.fundedResearch = cap(
    itemCount(fr.isMain) +
      0.5 * itemCount(fr.isParticipant) +
      itemCount(fr.isCenterOrLab),
    L.fundedResearch,
  );
  details.push({
    key: "scientificActivity.fundedResearch",
    formula: "principal investigator=1, participant=0.5, lab/center=1",
    score: sa.fundedResearch,
    limit: L.fundedResearch,
  });

  // 6) الأنشطة المجتمعية: درجة لكل نشاط مختلف له ملف تأكيد (بحد أقصى 5)
  sa.communityActivities = cap(
    (Array.isArray(activity.communityActivities) ? activity.communityActivities : []).reduce(
      (sum, item) => sum + (hasProof(item) ? 1 : 0),
      0,
    ),
    L.communityActivities,
  );
  details.push({
    key: "scientificActivity.communityActivities",
    formula: "1 point per distinct activity",
    pointsPerItem: 1,
    score: sa.communityActivities,
    limit: L.communityActivities,
  });

  sa.total = cap(
    sa.awardsGrantsPatents +
      sa.scientificBodyMembership +
      sa.conferenceParticipation +
      sa.academicActivities +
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
  const Grades = require("../../../models/encouraging/general/grades");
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
    hint: `درجة لكل ${CITATIONS_PER_POINT} استشهادًا كاملًا، بحد أقصى ${EVALUATION_LIMITS.scipScore.citationsScore}`,
  },
  "scipScore.total": {
    label: "إجمالي النشر العلمي",
    hint: `مجموع h-index والاقتباسات، بحد أقصى ${EVALUATION_LIMITS.scipScore.total}`,
  },
  "internationalResearchEvaluationScore.quartileScore": {
    label: "درجة الربع (Quartile)",
    hint: `تصنيف Web of Science خلال آخر ${RECENT_YEARS_WINDOW} سنوات: q1=${QUARTILE_POINTS.q1}، q2=${QUARTILE_POINTS.q2}، q3=${QUARTILE_POINTS.q3}، q4=${QUARTILE_POINTS.q4}، بحد أقصى ${EVALUATION_LIMITS.internationalResearchEvaluationScore.quartileScore}`,
  },
  "internationalResearchEvaluationScore.researchRoleScore": {
    label: "درجة دور الباحث",
    hint: `${ROLE_POINTS} للباحث الأول + ${ROLE_POINTS} للباحث المراسل لنفس البحث (بحد أقصى ${MAX_ROLE_POINTS_PER_RESEARCH} لكل بحث، وآخر ${RECENT_YEARS_WINDOW} سنوات)، بحد أقصى ${EVALUATION_LIMITS.internationalResearchEvaluationScore.researchRoleScore}`,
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
  "scientificActivity.academicActivities": {
    label: "الأنشطة الأكاديمية",
    hint: `الإشراف والمؤلفات والتحكيم، بحد أقصى ${EVALUATION_LIMITS.scientificActivity.academicActivities}`,
  },
  "scientificActivity.fundedResearch": {
    label: "الأبحاث الممولة",
    hint: `باحث رئيسي ومشارك ومعامل ومراكز، بحد أقصى ${EVALUATION_LIMITS.scientificActivity.fundedResearch}`,
  },
  "scientificActivity.communityActivities": {
    label: "الأنشطة المجتمعية",
    hint: `درجة لكل نشاط مختلف، بحد أقصى ${EVALUATION_LIMITS.scientificActivity.communityActivities}`,
  },
  "scientificActivity.total": {
    label: "إجمالي النشاط العلمي والمجتمعي",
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
  const referenceDate = submissionDateOf(application);
  for (const entry of application?.internationalResearchEvaluation || []) {
    if (!isWithinRecentWindow(entry?.publishDate, referenceDate)) continue;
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
