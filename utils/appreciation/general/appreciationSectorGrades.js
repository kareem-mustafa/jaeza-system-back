// مصدر الحقيقة الوحيد لأوزان تقييم القطاع العام (جائزة التقديرية - العلوم) ودالة الحساب.
// نسخة معدّلة من utils/superiority/general/generalSectorGrades.js بقواعد استمارة التقديرية:
// أ) النشر الدولي (Scopus) = 40، ب) النشاط العلمي = 40،
// ج) الأنشطة المجتمعية والمناصب الإدارية = 20 — ومن غير قسم الأبحاث الدولية إطلاقًا.
// الأوزان هنا مطابقة لاستمارة تقييم نيل جائزة الجامعة التقديرية (في مجال العلوم).
// أي تغيير في الأوزان يتم هنا فقط، والموديل والفاليديشن يستوردانه.

// أقصى الدرجات: المصدر في ملف مستقل كي يقدر `config/formRules.js` (الذي يُرسل
// كـmetadata للواجهة الأمامية) أن يقرأها من دون أن يسحب موديلات Mongoose.
const { EVALUATION_LIMITS } = require("./evaluationLimits");

// درجة لكل H-index واحد (بحد أقصى 25) — موقع Scopus
const HINDEX_POINTS = 1;
// درجة لكل 100 استشهاد كاملة (بحد أقصى 15) — موقع Scopus
const CITATIONS_PER_POINT = 100;

// درجة لكل 3 رسائل ماجستير أو دكتوراه (درجة كاملة فقط)
const THESES_PER_POINT = 3;

const PUBLISHED_WORK_POINTS = {
  international: 2, // كتاب منشور دولي
  local: 1, // كتاب منشور محلي
  chapter: 0.5, // فصل في كتاب
  review: 0.5, // بحث مرجعي Review
};

// المناصب الإدارية: رئيس/نائب رئيس جامعة/مناصب مرموقة خارج الجامعة = 5،
// عميد/وكيل كلية = 4، رئيس قسم/مدير برنامج أكاديمي = 3
const ADMIN_POSITION_POINTS = {
  "رئيس جامعة": 5,
  "نائب رئيس جامعة": 5,
  "مناصب مرموقة خارج الجامعة": 5,
  "عميد كلية": 4,
  "وكيل كلية": 4,
  "رئيس قسم": 3,
  "مدير برنامج أكاديمي": 3,
};

const titlesOf = (entry) => {
  if (!entry) return [];
  return Array.isArray(entry.title) ? entry.title : [entry.title];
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
    scientificActivity: {},
    communityActivity: {},
  };

  // أ) النشر العلمي الدولي (Scopus)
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
  details.push(
    {
      key: "scipScore.hindexScore",
      formula: "1 point per h-index (max 25)",
      quantity: hIndex,
      pointsPerItem: HINDEX_POINTS,
      proof: publishingHasProof,
      score: hindexScore,
      limit: EVALUATION_LIMITS.scipScore.hindexScore,
    },
    {
      key: "scipScore.citationsScore",
      formula: "1 point per 100 full citations (max 15)",
      quantity: citationUnits,
      pointsPerItem: 1,
      proof: publishingHasProof,
      score: citationsScore,
      limit: EVALUATION_LIMITS.scipScore.citationsScore,
    },
    {
      key: "scipScore.total",
      formula: "hindexScore + citationsScore",
      score: score.scipScore.total,
      limit: EVALUATION_LIMITS.scipScore.total,
    },
  );

  // ب) النشاط العلمي (40)
  const L = EVALUATION_LIMITS.scientificActivity;
  const sa = score.scientificActivity;

  // 1) الجوائز والمنح وبراءات الاختراع: عالمي=2، إقليمي=1، محلي=0.5 (جوائز فقط)
  //    جوائز الجامعة غير محسوبة — لا حقل لها في الـsubschema أصلًا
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
    formula: "global=2, regional=1, local=0.5 (university awards not counted)",
    score: sa.awardsGrantsPatents,
    limit: L.awardsGrantsPatents,
  });

  // 2) هيئات النشر الدولية / الجمعيات العلمية:
  //    تحرير Scopus/WOS=1، جمعية متخصصة=1، تحرير محلية=0.5
  const sbm = activity.scientificBodyMembership || {};
  sa.scientificBodyMembership = cap(
    itemCount(sbm.isInternational) +
      itemCount(sbm.isSpecial) +
      0.5 * itemCount(sbm.isLocal),
    L.scientificBodyMembership,
  );
  details.push({
    key: "scientificActivity.scientificBodyMembership",
    formula: "scopus/wos editorial board=1, specialized society=1, local journal board=0.5",
    score: sa.scientificBodyMembership,
    limit: L.scientificBodyMembership,
  });

  // 3) المؤتمرات وورش العمل: دولي=1، محلي=0.5، تنظيم/رئاسة جلسات=0.5
  //    (المعارض الفنية ليست على استمارة التقديرية للعلوم)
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

  // 6) التحكيم: 0.5 لكل مجلة Scopus/WOS، و0.5 لكل رسالة/كتاب/لجنة ترقيات
  //    (isPromotionCommittee علم خاص باستمارة التقديرية على نسختها من الـ subschema)
  const rev = activity.reviewActivities || {};
  sa.reviewActivities = cap(
    0.5 *
      (itemCount(rev.isInternational) +
        itemCount(rev.isThesis) +
        itemCount(rev.isBook) +
        itemCount(rev.isPromotionCommittee)),
    L.reviewActivities,
  );
  details.push({
    key: "scientificActivity.reviewActivities",
    formula: "0.5 per scopus/wos journal, thesis, book, or promotion-committee review",
    pointsPerItem: 0.5,
    score: sa.reviewActivities,
    limit: L.reviewActivities,
  });

  // 7) المشروعات الممولة: باحث رئيسي (تمويل أكاديمي/دولي)=1.5، مشارك=1،
  //    تمويل جامعي=0.5، معمل/مركز متخصص=2
  const fr = activity.fundedResearch || {};
  sa.fundedResearch = cap(
    1.5 * itemCount(fr.isMain) +
      itemCount(fr.isParticipant) +
      0.5 * itemCount(fr.isUni) +
      2 * itemCount(fr.isCenterOrLab),
    L.fundedResearch,
  );
  details.push({
    key: "scientificActivity.fundedResearch",
    formula: "principal investigator=1.5, participant=1, university-funded=0.5, lab/center=2",
    score: sa.fundedResearch,
    limit: L.fundedResearch,
  });

  sa.total = cap(
    sa.awardsGrantsPatents +
      sa.scientificBodyMembership +
      sa.conferenceParticipation +
      sa.thesisSupervision +
      sa.publishedWorks +
      sa.reviewActivities +
      sa.fundedResearch,
    L.total,
  );
  details.push({
    key: "scientificActivity.total",
    formula: "sum of all scientific activity items",
    score: sa.total,
    limit: L.total,
  });

  // ج) الأنشطة المجتمعية والمناصب الإدارية (20)
  const C = EVALUATION_LIMITS.communityActivity;
  const ca = score.communityActivity;

  // 1) الأنشطة المجتمعية: درجة لكل نشاط له ملف إثبات (بحد أقصى 15)
  ca.communityActivitySub = cap(
    (activity.communityActivities || []).reduce(
      (sum, item) => sum + (hasProof(item) ? 1 : 0),
      0,
    ),
    C.communityActivitySub,
  );
  details.push({
    key: "communityActivity.communityActivitySub",
    formula: "1 point per activity",
    pointsPerItem: 1,
    score: ca.communityActivitySub,
    limit: C.communityActivitySub,
  });

  // 2) المناصب الإدارية: 5/4/3 حسب المنصب، والمجموع مقصوص عند 5
  //    (يُحتسب المنصب مرة لكل ظهور — ولا يُضرب في count كما في بنود الـflags،
  //     ويجب أن يكون لكل عنصر ملف إثبات كما في كل بند محتسب)
  ca.administrativePositions = cap(
    (activity.administrativePositions || []).reduce(
      (sum, entry) =>
        sum +
        (hasProof(entry)
          ? titlesOf(entry).reduce((s, t) => s + (ADMIN_POSITION_POINTS[t] ?? 0), 0)
          : 0),
      0,
    ),
    C.administrativePositions,
  );
  details.push({
    key: "communityActivity.administrativePositions",
    formula: "president/vice/prestigious=5, dean/vice-dean=4, dept-head/program-director=3 (summed, capped at 5)",
    score: ca.administrativePositions,
    limit: C.administrativePositions,
  });

  ca.total = cap(
    ca.communityActivitySub + ca.administrativePositions,
    C.total,
  );
  details.push({
    key: "communityActivity.total",
    formula: "community activities + administrative positions",
    score: ca.total,
    limit: C.total,
  });

  score.finalScore = cap(
    score.scipScore.total + sa.total + ca.total,
    EVALUATION_LIMITS.finalScore,
  );
  details.push({
    key: "finalScore",
    formula: "scipScore + scientificActivity + communityActivity",
    score: score.finalScore,
    limit: EVALUATION_LIMITS.finalScore,
  });

  return { evaluation: score, scoreDetails: details };
};

// حساب الدرجات المقترحة من الطلب + حفظها في مستند Grades (upsert واحد).
// مستند Grades هنا الخاص بالتقديرية، فننفّذ require داخل الدالة لتجنّب
// الاعتماد الدائري (كما تفعل نسخة التفوق).
const upsertSuggestedGrades = async (application) => {
  const Grades = require("../../../models/appreciation/general/grades");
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
  "scientificActivity.awardsGrantsPatents": {
    label: "الجوائز والمنح وبراءات الاختراع",
    hint: `حسب النطاق (عالمي/إقليمي/محلي) — جوائز الجامعة غير محسوبة، بحد أقصى ${EVALUATION_LIMITS.scientificActivity.awardsGrantsPatents}`,
  },
  "scientificActivity.scientificBodyMembership": {
    label: "العضوية في الهيئات العلمية",
    hint: `هيئات تحرير Scopus/WOS والجمعيات المتخصصة والمحلية، بحد أقصى ${EVALUATION_LIMITS.scientificActivity.scientificBodyMembership}`,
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
    hint: `مجلات Scopus/WOS ورسائل وكتب ولجان الترقيات، بحد أقصى ${EVALUATION_LIMITS.scientificActivity.reviewActivities}`,
  },
  "scientificActivity.fundedResearch": {
    label: "الأبحاث الممولة",
    hint: `باحث رئيسي ومشارك وتمويل جامعي ومعامل ومراكز، بحد أقصى ${EVALUATION_LIMITS.scientificActivity.fundedResearch}`,
  },
  "scientificActivity.total": {
    label: "إجمالي النشاط العلمي",
    hint: `مجموع كل بنود النشاط العلمي، بحد أقصى ${EVALUATION_LIMITS.scientificActivity.total}`,
  },
  "communityActivity.communityActivitySub": {
    label: "الأنشطة المجتمعية",
    hint: `درجة لكل نشاط له إثبات، بحد أقصى ${EVALUATION_LIMITS.communityActivity.communityActivitySub}`,
  },
  "communityActivity.administrativePositions": {
    label: "المناصب الإدارية",
    hint: `رئيس/نائب رئيس جامعة=5، عميد/وكيل كلية=4، رئيس قسم/مدير برنامج=3 — المجموع بحد أقصى ${EVALUATION_LIMITS.communityActivity.administrativePositions}`,
  },
  "communityActivity.total": {
    label: "إجمالي النشاط المجتمعي والمناصب الإدارية",
    hint: `مجموع الأنشطة المجتمعية والمناصب الإدارية، بحد أقصى ${EVALUATION_LIMITS.communityActivity.total}`,
  },
  finalScore: {
    label: "الدرجة النهائية",
    hint: `مجموع كل الأقسام، بحد أقصى ${EVALUATION_LIMITS.finalScore}`,
  },
};

const decorateScoreDetails = (details) => {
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
