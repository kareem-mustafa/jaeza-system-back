const {
  ADMINISTRATIVE_POSITION_PARENT,
} = require("./references");

const config = {
  key: "appreciation",
  prizeTitle: "جائزة الجامعة التقديرية",
  sectorTitle: "العلوم (علوم اساسية وهندسية - علوم زراعية وبيطرية - علوم طبية)",
  limits: {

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

    communityActivity: {
      total: 20,
      communityActivitySub: 15,
      administrativePositions: 5,
    },
    finalScore: 100,
  },

  scipItems: [
    { key: "hindexScore", max: 25 },
    { key: "citationsScore", max: 15 },
  ],
  activityItems: [
    { key: "awardsGrantsPatents", max: 5 },
    { key: "scientificBodyMembership", max: 5 },
    { key: "conferenceParticipation", max: 5 },
    { key: "thesisSupervision", max: 5 },
    { key: "publishedWorks", max: 5 },
    { key: "reviewActivities", max: 5 },
    { key: "fundedResearch", max: 10 },
  ],
  communityItems: [
    { key: "communityActivitySub", max: 15 },
    { key: "administrativePositions", max: 5 },
  ],
  enums: {
    publicationScopes: ["international", "local", "chapter", "review"],
  },

  // نقاط بنود استمارة التقديرية (علوم) — لا تُستخدم في أي جائزة أخرى.
  points: {
    awardsGrantsPatents: { global: 2, regional: 1, local: 0.5 },
    scientificBodyMembership: { international: 1, special: 1, local: 0.5 },
    conferenceParticipation: { international: 1, local: 0.5, organizing: 0.5 },
    publishedWorks: { international: 2, local: 1, chapter: 0.5, review: 0.5 },
    reviewActivities: 0.5,
    fundedResearch: {
      main: 1.5,
      participant: 1,
      university: 0.5,
      centerOrLab: 2,
    },
    administrativePositions: {
      "رئيس جامعة": 5,
      "نائب رئيس جامعة": 5,
      "مناصب مرموقة خارج الجامعة": 5,
      "عميد كلية": 4,
      "وكيل كلية": 4,
      "رئيس قسم": 3,
      "مدير برنامج أكاديمي": 3,
    },
  },

  scoreInfo: {
    "scipScore.total": {
      label: "إجمالي النشر العلمي الدولي",
      hint: "H-index + الاستشهادات، بحد أقصى 40",
    },
    "scipScore.hindexScore": {
      label: "عدد H-index",
      hint: "درجة واحدة لكل H-index، بحد أقصى 25 درجة",
    },
    "scipScore.citationsScore": {
      label: "معدل عدد الاستشهادات Citations",
      hint: "درجة واحدة لكل 100 استشهاد Citations، بحد أقصى 15 درجة",
    },
    "scientificActivity.total": {
      label: "إجمالي الأنشطة العلمية",
      hint: "مجموع بنود النشاط، بحد أقصى 40",
    },
    "scientificActivity.awardsGrantsPatents": {
      label: "الجوائز والمنح وبراءات الاختراع",
      hint: "عالمي=2، إقليمي=1، محلي=0.5؛ جوائز النشر الجامعية لا تُحتسب، وبراءات الاختراع بغير جهة إصدار مستبعدة، بحد أقصى 5",
    },
    "scientificActivity.scientificBodyMembership": {
      label: "الانضمام لهيئات النشر الدولية أو عضوية الجمعيات العلمية المتخصصة",
      hint: "هيئة تحرير مجلة دولية مفهرسة في Scopus/WoS=1، عضوية جمعية علمية متخصصة=1، هيئة تحرير مجلة محلية=0.5، بحد أقصى 5",
    },
    "scientificActivity.conferenceParticipation": {
      label: "المشاركة في المؤتمرات الدولية وورش العمل",
      hint: "حضور مؤتمر دولي=1، حضور مؤتمر محلي=0.5، تنظيم مؤتمر أو ورشة عمل أو رئاسة جلسات=0.5، بحد أقصى 5",
    },
    "scientificActivity.thesisSupervision": {
      label: "الإشراف على الرسائل العلمية",
      hint: "درجة واحدة لكل 3 رسائل ماجستير أو دكتوراه، بحد أقصى 5",
    },
    "scientificActivity.publishedWorks": {
      label: "مؤلفات علمية نشرتها دور نشر دولية",
      hint: "كتاب دولي=2، كتاب محلي=1، فصل من كتاب=0.5، ورقة مراجعة=0.5، بحد أقصى 5",
    },
    "scientificActivity.reviewActivities": {
      label: "التحكيم العلمي للمجلات المتخصصة والتحكيم الخارجي للرسائل والكتب ولجان الترقيات",
      hint: "0.5 لكل مجلة مفهرسة في Scopus/WoS، و0.5 لكل رسالة أو كتاب أو لجنة علمية، بحد أقصى 5",
    },
    "scientificActivity.fundedResearch": {
      label: "الحصول على منح المشروعات البحثية الممولة أو إنشاء المعامل والمراكز البحثية",
      hint: "باحث رئيسي لمشروع ممول من أكاديمية البحث العلمي أو جهة دولية=1.5، باحث مشارك=1، مشروع ممول من الجامعة=0.5، إنشاء معمل تخصصي أو مركز بحثي=2، بحد أقصى 10",
    },
    "communityActivity.total": {
      label: "إجمالي الأنشطة الإدارية والمجتمعية",
      hint: "الأنشطة + المناصب الإدارية، بحد أقصى 20",
    },
    "communityActivity.communityActivitySub": {
      label: "الأنشطة الإدارية والمجتمعية",
      hint: "درجة واحدة عن كل نشاط مختلف، بحد أقصى 15",
    },
    "communityActivity.administrativePositions": {
      label: "المناصب الإدارية",
      hint: "رئيس جامعة/نائب رئيس جامعة/مناصب مرموقة خارج الجامعة=5، عميد كلية/وكيل كلية=4، رئيس قسم/مدير برنامج أكاديمي=3، بحد أقصى 5",
    },
    finalScore: {
      label: "الدرجة النهائية",
      hint: "مجموع كل الأقسام، بحد أقصى 100",
    },
  },
};

const assertTotals = () => {
  const L = config.limits;
  const scipSum = config.scipItems.reduce((sum, item) => sum + item.max, 0);
  if (scipSum !== L.scipScore.total) {
    throw new Error(
      `[scoringConfig.general] بنود النشر العلمي ${scipSum} لا تساوي ${L.scipScore.total}`,
    );
  }
  const activitySum = config.activityItems.reduce((sum, item) => sum + item.max, 0);
  if (activitySum !== L.scientificActivity.total) {
    throw new Error(
      `[scoringConfig.general] بنود الأنشطة العلمية ${activitySum} لا تساوي ${L.scientificActivity.total}`,
    );
  }
  const communitySum = config.communityItems.reduce((sum, item) => sum + item.max, 0);
  if (communitySum !== L.communityActivity.total) {
    throw new Error(
      `[scoringConfig.general] بنود الأنشطة الإدارية والمجتمعية ${communitySum} لا تساوي ${L.communityActivity.total}`,
    );
  }
  const total = L.scipScore.total + L.scientificActivity.total + L.communityActivity.total;
  if (total !== L.finalScore) {
    throw new Error(`[scoringConfig.general] مجموع الأقسام ${total} لا يساوي ${L.finalScore}`);
  }
  return {
    publication: L.scipScore.total,
    scientificActivity: L.scientificActivity.total,
    communityActivity: L.communityActivity.total,
    final: L.finalScore,
  };
};

assertTotals();

"use strict";

const clamp = (value, max) => {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return 0;
  return max === undefined ? n : Math.min(n, max);
};

const round2 = (value) => Math.round((Number(value) || 0) * 100) / 100;

const isProvided = (value) =>
  value !== null &&
  value !== undefined &&
  String(value).trim() !== "" &&
  Number.isFinite(Number(value));

const isPlainObject = (value) =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

// عدد الوحدات في itemFlag: العدد المعبأ، أو وحدة واحدة إذا كان العنصر مفعّلًا فقط.
const flagCount = (flag) => {
  if (flag === null || flag === undefined) return 0;
  if (typeof flag === "number") {
    return isProvided(flag) ? Math.max(0, Math.floor(Number(flag))) : 0;
  }
  if (!isPlainObject(flag)) return 0;
  if (flag.active === false) return 0;
  if (isProvided(flag.count)) {
    const count = Number(flag.count);
    return count > 0 ? Math.floor(count) : 0;
  }
  return flag.active === true ? 1 : 0;
};

const sumFlags = (scope, entries, points) => {
  if (!isPlainObject(scope)) return 0;
  if (scope.active === false) return 0;
  let total = 0;
  for (const [key, pointKey] of entries) {
    total += flagCount(scope[key]) * Number(points?.[pointKey] || 0);
  }
  return total;
};

// درجة H-index = min(HIndex, 25).
const hIndexScore = (value, cfg = config) =>
  isProvided(value)
    ? clamp(Math.floor(Number(value)), cfg.limits.scipScore.hindexScore)
    : 0;

// درجة الاقتباسات = min(floor(citations / 100), 15) — مجموعات كاملة من 100 فقط.
const citationsScore = (value, cfg = config) =>
  isProvided(value)
    ? clamp(Math.floor(Number(value) / 100), cfg.limits.scipScore.citationsScore)
    : 0;

// درجة الإشراف = min(floor(theses / 3), 5).
const thesisSupervisionScore = (value, cfg = config) => {
  const count = isPlainObject(value)
    ? flagCount(value.isSupervised ?? value)
    : isProvided(value)
      ? Math.max(0, Number(value))
      : 0;
  return clamp(Math.floor(count / 3), cfg.limits.scientificActivity.thesisSupervision);
};

// الجوائز والمنح وبراءات الاختراع: عالمي=2، إقليمي=1، محلي=0.5.
const awardsGrantsPatentsScore = (value, cfg = config) => {
  if (!isPlainObject(value)) return 0;
  const points = cfg.points.awardsGrantsPatents;
  const total =
    sumFlags(
      value.isGlobal,
      [
        ["award", "global"],
        ["grants", "global"],
        ["patents", "global"],
      ],
      points,
    ) +
    sumFlags(
      value.isRegional,
      [
        ["award", "regional"],
        ["grants", "regional"],
      ],
      points,
    ) +
    sumFlags(value.isLocal, [["award", "local"]], points);
  return clamp(total, cfg.limits.scientificActivity.awardsGrantsPatents);
};

// هيئات النشر والجمعيات: دولي=1، جمعية متخصصة=1، محلي=0.5.
const scientificBodyMembershipScore = (value, cfg = config) => {
  if (!isPlainObject(value)) return 0;
  const points = cfg.points.scientificBodyMembership;
  const total =
    flagCount(value.isInternational) * points.international +
    flagCount(value.isSpecial) * points.special +
    flagCount(value.isLocal) * points.local;
  return clamp(total, cfg.limits.scientificActivity.scientificBodyMembership);
};

// المؤتمرات وورش العمل: دولي=1، محلي=0.5، تنظيم أو رئاسة=0.5.
const conferenceParticipationScore = (value, cfg = config) => {
  if (!isPlainObject(value)) return 0;
  const points = cfg.points.conferenceParticipation;
  const total =
    flagCount(value.isInternationalConference) * points.international +
    flagCount(value.isLocalConference) * points.local +
    flagCount(value.isOrganizing) * points.organizing;
  return clamp(total, cfg.limits.scientificActivity.conferenceParticipation);
};

// التحكيم: 0.5 لكل مجلة/رسالة/كتاب/لجنة.
const reviewActivitiesScore = (value, cfg = config) => {
  if (!isPlainObject(value)) return 0;
  const points = cfg.points.reviewActivities;
  const total = ["isInternational", "isThesis", "isBook", "isPromotionCommittee"].reduce(
    (sum, key) => sum + flagCount(value[key]) * points,
    0,
  );
  return clamp(total, cfg.limits.scientificActivity.reviewActivities);
};

// المشروعات والمعامل والمراكز: رئيسي=1.5، مشارك=1، ممول جامعي=0.5، معمل/مركز=2.
const fundedResearchScore = (value, cfg = config) => {
  if (!isPlainObject(value)) return 0;
  const points = cfg.points.fundedResearch;
  const total =
    flagCount(value.isMain) * points.main +
    flagCount(value.isParticipant) * points.participant +
    flagCount(value.isUni) * points.university +
    flagCount(value.isCenterOrLab) * points.centerOrLab;
  return clamp(total, cfg.limits.scientificActivity.fundedResearch);
};

const PUBLICATION_SCOPE_ALIASES = {
  "دولي": "international",
  "محلي": "local",
  "فصل من كتاب": "chapter",
  "مراجعة": "review",
};

const publicationScopeOf = (value) => {
  const raw = String(value ?? "").trim().toLowerCase();
  return PUBLICATION_SCOPE_ALIASES[raw] || raw;
};

// المؤلفات: دولي=2، محلي=1، فصل=0.5، مراجعة=0.5.
const publishedWorksScore = (value, cfg = config) => {
  if (!Array.isArray(value)) return 0;
  const points = cfg.points.publishedWorks;
  const total = value.reduce(
    (sum, row) => sum + Number(points[publicationScopeOf(row?.scope)] || 0),
    0,
  );
  return clamp(total, cfg.limits.scientificActivity.publishedWorks);
};

const normalizeArabicTitle = (value) =>
  String(value ?? "")
    .trim()
    .replace(/[أإآٱ]/g, "ا")
    .replace(/[ًٌٍَُِّْـ]/g, "");

// الأنشطة الإدارية والمجتمعية: درجة واحدة عن كل نشاط مختلف.
const communityActivitiesScore = (value, cfg = config) => {
  if (!Array.isArray(value)) return 0;
  const titles = new Set();
  const parentKey = normalizeArabicTitle(ADMINISTRATIVE_POSITION_PARENT);
  for (const row of value) {
    const list = Array.isArray(row?.title) ? row.title : [row?.title];
    for (const title of list) {
      const key = normalizeArabicTitle(title);
      if (key && key !== parentKey) titles.add(key);
    }
  }
  return clamp(titles.size, cfg.limits.communityActivity.communityActivitySub);
};

const administrativePositionPoints = (title, cfg = config) => {
  const points = cfg.points.administrativePositions;
  if (points[title] !== undefined) return Number(points[title] || 0);
  const key = normalizeArabicTitle(title);
  const match = Object.keys(points).find(
    (candidate) => normalizeArabicTitle(candidate) === key,
  );
  return match ? Number(points[match] || 0) : 0;
};

// المناصب الإدارية: 5/4/3 حسب المنصب، بحد أقصى 5 مهما تعددت.
const administrativePositionsScore = (value, cfg = config) => {
  if (!Array.isArray(value)) return 0;
  const titles = new Set();
  for (const row of value) {
    const list = Array.isArray(row?.title)
      ? row.title
      : [row?.title ?? row?.administrativePosition];
    for (const title of list) {
      const key = normalizeArabicTitle(title);
      if (key) titles.add(key);
    }
  }
  const total = [...titles].reduce(
    (sum, title) => sum + administrativePositionPoints(title, cfg),
    0,
  );
  return clamp(total, cfg.limits.communityActivity.administrativePositions);
};

const derivePublicationScores = (application, cfg = config) => {
  const publishing = application?.internationalPublishing;
  return {
    hindexScore:
      isPlainObject(publishing) && isProvided(publishing.hIndex)
        ? hIndexScore(publishing.hIndex, cfg)
        : null,
    citationsScore:
      isPlainObject(publishing) && isProvided(publishing.citations)
        ? citationsScore(publishing.citations, cfg)
        : null,
  };
};

const activitySourceOf = (application, key) => {
  const activity = application?.scientificActivity;
  if (!isPlainObject(activity)) return undefined;
  if (activity[key] !== undefined) return activity[key];
  if (isPlainObject(activity.academicActivities) && activity.academicActivities[key] !== undefined) {
    return activity.academicActivities[key];
  }
  return undefined;
};

const deriveScientificActivityScores = (application, cfg = config) => {
  const scores = {};
  const assign = (key, scorer) => {
    const source = activitySourceOf(application, key);
    if (source !== undefined) scores[key] = scorer(source, cfg);
  };
  assign("awardsGrantsPatents", awardsGrantsPatentsScore);
  assign("scientificBodyMembership", scientificBodyMembershipScore);
  assign("conferenceParticipation", conferenceParticipationScore);
  assign("thesisSupervision", thesisSupervisionScore);
  assign("publishedWorks", publishedWorksScore);
  assign("reviewActivities", reviewActivitiesScore);
  assign("fundedResearch", fundedResearchScore);
  return scores;
};

const deriveCommunityScores = (application, cfg = config) => {
  const activity = application?.scientificActivity;
  const scores = {};
  if (!isPlainObject(activity)) return scores;
  if (Array.isArray(activity.communityActivities)) {
    scores.communityActivitySub = communityActivitiesScore(
      activity.communityActivities,
      cfg,
    );
  }
  if (Array.isArray(activity.administrativePositions)) {
    scores.administrativePositions = administrativePositionsScore(
      activity.administrativePositions,
      cfg,
    );
  }
  return scores;
};

const normalizeEvaluation = (input = {}, application, cfg = config) => {
  const payload = isPlainObject(input) ? input : {};
  const L = cfg.limits;
  const scipLimits = L.scipScore;

  // أ- النشر العلمي الدولي: تُحسب من بيانات الطلب (Scopus) إن وُجدت،
  // وإلا تُقبل الدرجة المرسلة بعد تطبيق السقف.
  const publication = { total: 0 };
  const derivedPublication = derivePublicationScores(application, cfg);
  const hindexScore =
    derivedPublication.hindexScore !== null
      ? clamp(derivedPublication.hindexScore, scipLimits.hindexScore)
      : clamp(payload.scipScore?.hindexScore, scipLimits.hindexScore);
  const citationsScore =
    derivedPublication.citationsScore !== null
      ? clamp(derivedPublication.citationsScore, scipLimits.citationsScore)
      : clamp(payload.scipScore?.citationsScore, scipLimits.citationsScore);
  publication.hindexScore = round2(hindexScore);
  publication.citationsScore = round2(citationsScore);
  publication.total = clamp(hindexScore + citationsScore, scipLimits.total);
  const evaluation = { scipScore: publication };

  // ب- الأنشطة العلمية: تُحسب البنود من بيانات الطلب عند توفرها، وإلا تُقبل
  // الدرجات المرسلة بعد تطبيق السقف الخاص بكل بند.
  const activity = { total: 0 };
  const derivedActivity = deriveScientificActivityScores(application, cfg);
  let activitySum = 0;
  for (const item of cfg.activityItems) {
    const derived = derivedActivity[item.key];
    const value =
      derived !== undefined
        ? clamp(derived, item.max)
        : clamp(payload.scientificActivity?.[item.key], item.max);
    activity[item.key] = round2(value);
    activitySum += value;
  }
  activity.total = clamp(activitySum, L.scientificActivity.total);
  evaluation.scientificActivity = activity;

  // ج- الأنشطة الإدارية والمجتمعية.
  const communityLimits = L.communityActivity;
  const derivedCommunity = deriveCommunityScores(application, cfg);
  const communityActivitySub =
    derivedCommunity.communityActivitySub !== undefined
      ? clamp(derivedCommunity.communityActivitySub, communityLimits.communityActivitySub)
      : clamp(payload.communityActivity?.communityActivitySub, communityLimits.communityActivitySub);
  const administrativePositions =
    derivedCommunity.administrativePositions !== undefined
      ? clamp(derivedCommunity.administrativePositions, communityLimits.administrativePositions)
      : clamp(payload.communityActivity?.administrativePositions, communityLimits.administrativePositions);
  evaluation.communityActivity = {
    communityActivitySub: round2(communityActivitySub),
    administrativePositions: round2(administrativePositions),
    total: clamp(communityActivitySub + administrativePositions, communityLimits.total),
  };

  evaluation.finalScore = clamp(
    evaluation.scipScore.total +
      activity.total +
      evaluation.communityActivity.total,
    L.finalScore,
  );

  if (payload.notes && typeof payload.notes === 'object' && !Array.isArray(payload.notes)) {
    const notes = {};
    for (const [key, value] of Object.entries(payload.notes)) {
      if (typeof value !== 'string') continue;
      const text = value.trim().slice(0, 1000);
      if (text) notes[key] = text;
    }
    if (Object.keys(notes).length > 0) evaluation.notes = notes;
  }

  return evaluation;
};

module.exports = config;
module.exports.clamp = clamp;
module.exports.normalizeEvaluation = normalizeEvaluation;
module.exports.assertTotals = assertTotals;
module.exports.hIndexScore = hIndexScore;
module.exports.citationsScore = citationsScore;
module.exports.thesisSupervisionScore = thesisSupervisionScore;
module.exports.awardsGrantsPatentsScore = awardsGrantsPatentsScore;
module.exports.scientificBodyMembershipScore = scientificBodyMembershipScore;
module.exports.conferenceParticipationScore = conferenceParticipationScore;
module.exports.publishedWorksScore = publishedWorksScore;
module.exports.reviewActivitiesScore = reviewActivitiesScore;
module.exports.fundedResearchScore = fundedResearchScore;
module.exports.communityActivitiesScore = communityActivitiesScore;
module.exports.administrativePositionsScore = administrativePositionsScore;
module.exports.derivePublicationScores = derivePublicationScores;
module.exports.deriveScientificActivityScores = deriveScientificActivityScores;
module.exports.deriveCommunityScores = deriveCommunityScores;
