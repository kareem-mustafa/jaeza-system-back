// قواعد تقييم «جائزة الجامعة التقديرية في العلوم الإنسانية والتربوية والتجارية».
// هذا الملف خاص بهذه الجائزة وحدها: أ=35 (أبحاث المجلس + الأبحاث الدولية، بحد
// أقصى 7 أبحاث)، ب=40، ج=25، والمجموع 100. لا تُستخدم هذه القواعد في أي جائزة
// أخرى، ولا تُستورد قيمها من جائزة التفوق أو التشجيعية.
const {
  ADMINISTRATIVE_POSITION_PARENT,
} = require("./references");
const {
  normalizeResearcherRole,
  normalizeQuartile,
  normalizeIsSpecialized,
} = require("./research");

const config = {
  key: "appreciation",
  prizeTitle: "جائزة الجامعة التقديرية",
  limits: {

    publishing: 35,
    researchEvaluation: null,

    // القسم (أ): 7 أبحاث كحد أقصى إجمالًا (مجلس + دولي)، ونافذة 5 سنوات.
    researchMaxPapers: 7,
    researchYearsWindow: 5,

    activity: { total: 40 },

    community: {
      total: 25,
      communityActivitiesSub: 20,
      administrativePositions: 5,
    },
    finalScore: 100,
    researchScoreMax: 5,
    researcherRoleScoreMax: 2,
  },

  activityItems: [
    {
      key: "awardsGrantsPatents",
      kind: "awardsGrantsPatents",
      max: 5,
    },
    {
      key: "scientificBodyMembership",
      kind: "scientificBodyMembership",
      max: 5,
    },
    {
      key: "conferenceParticipation",
      kind: "conferenceParticipation",
      max: 5,
    },
    {
      key: "thesisSupervision",
      kind: "thesisSupervision",
      max: 15,
    },
    {
      key: "publishedWorks_reviewActivities_fundedResearch_bookTranslation",
      kind: "combined",
      max: 10,
    },
  ],

  // نقاط بنود استمارة التقديرية (العلوم الإنسانية) — لا تُستخدم في أي جائزة أخرى.
  points: {
    researcherRole: { "وحيد": 2, "مراسل": 1, "مشارك": 0.5 },
    awardsGrantsPatents: { global: 2, regional: 1, local: 0.5 },
    scientificBodyMembership: { international: 1, special: 0.5, local: 0.5 },
    conferenceParticipation: {
      international: 1,
      local: 0.5,
      organizing: 0.5,
      artsExhibition: 0.5,
    },
    publicationScope: {
      international: 2,
      local: 1,
      chapter: 1,
      review: 0.5,
    },
    reviewActivities: {
      international: 1,
      local: 0.5,
      thesis: 0.5,
      book: 0.5,
      promotionCommittee: 1,
    },
    fundedResearch: {
      main: 2,
      participant: 1,
      university: 0.5,
      // مركز/معمل بحثي ليس بندًا في الاستمارة الإنسانية الحالية؛ يبقى الحقل
      // مقبولًا للتوافق مع البيانات القديمة لكنه لا يضيف درجات.
      centerOrLab: 0,
    },
    bookTranslation: 3,
    communityActivities: {
      "المشاركة في إعداد وتنفيذ البرامج الدراسية": 2,
      "المشروعات القومية": 3,
      "المشاريع القومية": 3,
      "المشاركة في المشاريع القومية": 3,
      "المشاركة في المشروعات القومية": 3,
      "استشارات وخدمات مجتمعية وثقافية": 2,
      "استشارات وخدمات مجتمعية": 2,
      "برامج ذات مردود مجتمعي": 2,
      "الاشتراك في جمعيات خيرية ومنظمات المجتمع المدني": 2,
      "المشاركة في الأعمال الإنشائية": 2,
      "مدير وحدة الجودة بالكلية": 3,
      "رئيس معيار": 2,
      "عضو بأحد المعايير": 1,
      "أنشطة طلابية ومجتمعية": 2,
      "عضوية لجان ترقيات": 2,
      // بنود قديمة/إضافية موجودة في قائمة الأنشطة بالاستمارة.
      "القوافل": 2,
      "عضوية لجان علمية بالجامعة أو خارجها": 1,
      "المشاركة في أعمال الجودة": 2,
      "الأنشطة الجامعية": 2,
      "مشاركة في أعمال إنسانية": 2,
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
    councilApprovedResearchScore: {
      label: "النشر العلمي الدولي (أبحاث المجلس + الأبحاث الدولية)",
      hint:
        "أبحاث المجلس الأعلى (آخر 5 سنوات): تقدير 7 = 5 متخصصة/4 غير متخصصة، 5-6 = 4/3، 3-4 = 3/2، 1-2 = 2/1. " +
        "الأبحاث الدولية (آخر 5 سنوات): درجة البحث بحسب الربع والتخصص (Q1 متخصصة 5 / غير متخصصة 4 — Q2: 4 / 3 — Q3: 3 / 2 — Q4: 2 / 1) + دور الباحث (وحيد=2، مراسل=1، مشارك=0.5). " +
        "بحد أقصى 7 أبحاث و35 درجة.",
    },
    "scientificActivity.awardsGrantsPatents": {
      label: "الجوائز والمنح وبراءات الاختراع",
      hint: "عالمي=2، إقليمي=1، محلي=0.5 (لا تُحتسب جوائز الجامعة للنشر العلمي)، بحد أقصى 5",
    },
    "scientificActivity.scientificBodyMembership": {
      label: "الانضمام لهيئات النشر أو عضوية الجمعيات العلمية المتخصصة",
      hint:
        "هيئة تحرير مجلة دولية في Scopus/WOS=1، عضوية جمعية علمية متخصصة=0.5، " +
        "هيئة تحرير مجلة محلية=0.5، بحد أقصى 5",
    },
    "scientificActivity.conferenceParticipation": {
      label: "المشاركة في المؤتمرات الدولية وورش العمل - المشاركة في المعارض الفنية",
      hint:
        "حضور مؤتمر دولي بإلقاء بحث=1، حضور مؤتمر محلي بإلقاء بحث=0.5، " +
        "تنظيم مؤتمر أو ورشة عمل علمية أو رئاسة جلسات=0.5، معرض فني=0.5 — بحد أقصى 5",
    },
    "scientificActivity.thesisSupervision": {
      label: "الإشراف على الرسائل العلمية",
      hint: "درجة واحدة لكل رسالة ماجستير أو دكتوراه — بحد أقصى 15",
    },
    "scientificActivity.publishedWorks_reviewActivities_fundedResearch_bookTranslation":
      {
        label:
          "مؤلفات علمية منشورة في دور نشر - التحكيم للمجلات والتحكيم الخارجي للرسائل واللجان (الترقيات) وتحكيم الكتب المنشورة - المشاركة في المشروعات البحثية الممولة - تحقيق وترجمة كتب",
        hint:
          "كتاب دولي=2، محلي=1، فصل في كتاب=1، مراجعة=0.5؛ تحكيم مجلة دولية في Scopus/WOS=1، " +
          "مجلة محلية متخصصة=0.5، رسالة علمية أو كتاب منشور=0.5، لجان ترقيات=1؛ " +
          "تحقيق وترجمة كتب=3 للكتاب؛ باحث رئيسي ممول من الأكاديمية أو تمويل دولي=2، " +
          "باحث مشارك=1، مشارك في مشروع ممول من الجامعة=0.5 — بحد أقصى 10",
      },
    "scientificActivity.total": {
      label: "إجمالي الأنشطة العلمية والمجتمعية",
      hint: "مجموع بنود النشاط، بحد أقصى 40",
    },
    "communityActivities.communityActivitiesSub": {
      label: "الأنشطة المجتمعية",
      hint:
        "إعداد وتنفيذ البرامج الدراسية=2، المشاريع القومية=3، استشارات وخدمات مجتمعية=2، " +
        "برامج ذات مردود مجتمعي=2، جمعيات خيرية والمجتمع المدني=2، أعمال إنشائية=2، " +
        "مدير وحدة الجودة بالكلية=3، رئيس معيار=2، عضو بأحد المعايير=1، " +
        "أنشطة طلابية ومجتمعية=2 — بحد أقصى 20",
    },
    "communityActivities.administrativePositions": {
      label: "المناصب الإدارية",
      hint: "رئيس/نائب/مرموق=5، عميد/وكيل=4، رئيس قسم/مدير برنامج=3، بحد أقصى 5",
    },
    "communityActivities.total": {
      label: "إجمالي الأنشطة الإدارية والمجتمعية",
      hint: "الأنشطة المجتمعية + المناصب الإدارية، بحد أقصى 25",
    },
    finalScore: {
      label: "الدرجة النهائية",
      hint: "مجموع كل الأقسام، بحد أقصى 100",
    },
  },

};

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

const itemMax = (key, cfg = config) =>
  cfg.activityItems.find((item) => item.key === key)?.max ?? 0;

const normalizeTitleKey = (value) =>
  String(value ?? "")
    .trim()
    .replace(/[أإآٱ]/g, "ا")
    .replace(/[ًٌٍَُِّْـ]/g, "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ");

const keyedPoints = (points) =>
  new Map(
    Object.entries(points || {}).map(([title, value]) => [
      normalizeTitleKey(title),
      Number(value) || 0,
    ]),
  );

const COMMUNITY_POINTS_BY_KEY = keyedPoints(config.points.communityActivities);
const ADMIN_POSITION_POINTS_BY_KEY = keyedPoints(
  config.points.administrativePositions,
);

// ── القسم (أ): جداول أبحاث المجلس والأبحاث الدولية ───────────────────────────

const COUNCIL_TABLE = {
  "7": { true: 5, false: 4 },
  "5-6": { true: 4, false: 3 },
  "3-4": { true: 3, false: 2 },
  "1-2": { true: 2, false: 1 },
};

const INTERNATIONAL_TABLE = {
  q1: {
    "وحيد": { true: 7, false: 6 },
    "مراسل": { true: 6, false: 5 },
    "مشارك": { true: 5, false: 4 },
  },
  q2: {
    "وحيد": { true: 6, false: 5 },
    "مراسل": { true: 5, false: 4 },
    "مشارك": { true: 4, false: 3 },
  },
  q3: {
    "وحيد": { true: 5, false: 4 },
    "مراسل": { true: 4, false: 3 },
    "مشارك": { true: 3, false: 2 },
  },
  q4: {
    "وحيد": { true: 4, false: 3 },
    "مراسل": { true: 3, false: 2 },
    "مشارك": { true: 2, false: 1 },
  },
};

const researchRowTotal = (row) =>
  (Number(row?.researchScore) || 0) + (Number(row?.researcherRoleScore) || 0);

const researchEntryId = (entry) => String(entry?._id ?? entry?.id ?? "").trim();

const councilResearchTotal = (entry) => {
  const band = String(entry?.councilRatingBand ?? "").trim();
  const specialized = normalizeIsSpecialized(entry?.isSpecialized);
  if (!COUNCIL_TABLE[band] || typeof specialized !== "boolean") return null;
  return COUNCIL_TABLE[band][String(specialized)];
};

const internationalResearchParts = (entry, cfg = config) => {
  const quartile = normalizeQuartile(entry?.quartile);
  const role = normalizeResearcherRole(
    entry?.researcherRole,
  );
  const specialized = normalizeIsSpecialized(entry?.isSpecialized);
  const row = INTERNATIONAL_TABLE[quartile]?.[role];
  if (!row || typeof specialized !== "boolean") return null;
  const total = row[String(specialized)];
  const roleScore = Number(cfg.points.researcherRole[role] || 0);
  return {
    total,
    researchScore: round2(total - roleScore),
    researcherRoleScore: round2(roleScore),
  };
};

const applicationResearchEntries = (application) => ({
  council: Array.isArray(application?.councilApprovedResearch)
    ? application.councilApprovedResearch
    : [],
  international: Array.isArray(application?.internationalResearchEvaluation)
    ? application.internationalResearchEvaluation
    : [],
});

// تاريخ التقديم هو مرجع نافذة الـ5 سنوات. بعض المستندات القديمة لا تحمل
// submittedAt، فنرجع إلى createdAt/updatedAt، وإن غاب الكل لا نستبعد أي بحث.
const researchReferenceDate = (application) => {
  const raw =
    application?.submittedAt ??
    application?.submittedDate ??
    application?.applicationDate ??
    application?.createdAt ??
    application?.updatedAt;
  if (!raw) return null;
  const date = raw instanceof Date ? raw : new Date(raw);
  return Number.isNaN(date.getTime()) ? null : date;
};

const withinResearchWindow = (publishDate, reference, years) => {
  if (!reference || !publishDate) return true;
  const date = publishDate instanceof Date ? publishDate : new Date(publishDate);
  if (Number.isNaN(date.getTime())) return true;
  const cutoff = new Date(
    Date.UTC(
      reference.getUTCFullYear() - years,
      reference.getUTCMonth(),
      reference.getUTCDate(),
    ),
  );
  return date.getTime() >= cutoff.getTime();
};

// يختار أفضل N صفوف (حسب مجموع درجة البحث + درجة الدور) بعد استبعاد الأبحاث
// الأقدم من نافذة 5 سنوات، ثم يرجع الصفوف المختارة فقط.
const pickCountedResearchRows = (rows, { application, cfg = config } = {}) => {
  const list = (Array.isArray(rows) ? rows : []).map((row, index) => ({
    row,
    index,
    total: researchRowTotal(row),
  }));
  const reference = researchReferenceDate(application);
  const years = Number(cfg.limits.researchYearsWindow) || null;
  const { council, international } = applicationResearchEntries(application);
  const entriesById = new Map();
  for (const entry of [...council, ...international]) {
    const id = researchEntryId(entry);
    if (id) entriesById.set(id, entry);
  }
  const hasApplicationResearch = entriesById.size > 0;
  const eligible = list.filter(({ row }) => {
    if (!hasApplicationResearch) return true;
    const entry = entriesById.get(String(row?.researchId || ""));
    // صفوف قديمة/مرسلة لا تقابلها أبحاث في الطلب تبقى محسوبة (توافق خلفي).
    if (!entry) return true;
    return years === null
      ? true
      : withinResearchWindow(entry.publishDate, reference, years);
  });
  eligible.sort((a, b) => b.total - a.total || a.index - b.index);
  const limit =
    Number.isFinite(cfg.limits.researchMaxPapers) &&
    cfg.limits.researchMaxPapers > 0
      ? cfg.limits.researchMaxPapers
      : eligible.length;
  return eligible.slice(0, limit).map((item) => item.row);
};

// يحسب درجة القسم (أ) من صفوف الأبحاث: أفضل 7 أبحاث إجمالًا، بسقف 35.
const deriveResearchSectionScores = ({
  councilRows,
  internationalRows,
  application,
  config: scoringConfig = config,
} = {}) => {
  const rows = [
    ...(Array.isArray(councilRows) ? councilRows : []),
    ...(Array.isArray(internationalRows) ? internationalRows : []),
  ];
  const countedRows = pickCountedResearchRows(rows, {
    application,
    cfg: scoringConfig,
  });
  const total = clamp(
    countedRows.reduce((sum, row) => sum + researchRowTotal(row), 0),
    scoringConfig.limits.publishing,
  );
  return {
    total: round2(total),
    councilScore: round2(total),
    internationalScore: 0,
    countedRows,
  };
};

// صفوف مشتقة من بيانات الطلب نفسها (لا من درجات العميل): أبحاث المجلس من
// تقدير المجلس والتخصص، والأبحاث الدولية من الربع والدور والتخصص.
const deriveResearchRows = (application, cfg = config) => {
  const { council, international } = applicationResearchEntries(application);
  const councilRows = [];
  const internationalRows = [];
  for (const entry of council) {
    const researchId = researchEntryId(entry);
    const total = councilResearchTotal(entry);
    if (!researchId || total === null) continue;
    councilRows.push({ researchId, researchScore: round2(total) });
  }
  for (const entry of international) {
    const researchId = researchEntryId(entry);
    const parts = internationalResearchParts(entry, cfg);
    if (!researchId || !parts) continue;
    internationalRows.push({
      researchId,
      researchScore: parts.researchScore,
      researcherRoleScore: parts.researcherRoleScore,
    });
  }
  return { councilRows, internationalRows };
};

// ── القسم (ب): الأنشطة العلمية والمجتمعية ────────────────────────────────────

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
  return clamp(total, itemMax("awardsGrantsPatents", cfg));
};

// هيئات النشر والجمعيات: دولي=1، جمعية متخصصة=0.5، محلي=0.5.
const scientificBodyMembershipScore = (value, cfg = config) => {
  if (!isPlainObject(value)) return 0;
  const points = cfg.points.scientificBodyMembership;
  const total =
    flagCount(value.isInternational) * points.international +
    flagCount(value.isSpecial) * points.special +
    flagCount(value.isLocal) * points.local;
  return clamp(total, itemMax("scientificBodyMembership", cfg));
};

// المؤتمرات وورش العمل والمعارض: دولي بإلقاء=1، محلي بإلقاء=0.5، تنظيم/رئاسة=0.5، معرض=0.5.
const conferenceParticipationScore = (value, cfg = config) => {
  if (!isPlainObject(value)) return 0;
  const points = cfg.points.conferenceParticipation;
  const total =
    flagCount(value.isInternationalConference) * points.international +
    flagCount(value.isLocalConference) * points.local +
    flagCount(value.isParticipatingConference ?? value.isOrganizing) *
      points.organizing +
    flagCount(value.isInternationalArtsExhibition) * points.artsExhibition +
    flagCount(value.isLocalArtsExhibition) * points.artsExhibition;
  return clamp(total, itemMax("conferenceParticipation", cfg));
};

// الإشراف على الرسائل: درجة واحدة لكل رسالة، بسقف 15.
const thesisSupervisionScore = (value, cfg = config) => {
  const count = isPlainObject(value)
    ? flagCount(value.isSupervised ?? value)
    : isProvided(value)
      ? Math.max(0, Math.floor(Number(value)))
      : 0;
  return clamp(count, itemMax("thesisSupervision", cfg));
};

const PUBLICATION_SCOPE_ALIASES = new Map(
  [
    ["international", "international"],
    ["دولي", "international"],
    ["دولية", "international"],
    ["local", "local"],
    ["محلي", "local"],
    ["محلية", "local"],
    ["chapter", "chapter"],
    ["فصل", "chapter"],
    ["فصل من كتاب", "chapter"],
    ["review", "review"],
    ["مراجعة", "review"],
  ].map(([alias, scope]) => [normalizeTitleKey(alias).toLowerCase(), scope]),
);

const publicationScopeOf = (value) => {
  const raw = normalizeTitleKey(value).toLowerCase();
  return PUBLICATION_SCOPE_ALIASES.get(raw) || raw;
};

// المؤلفات: دولي=2، محلي=1، فصل=1، مراجعة=0.5 (قبل سقف البند المجمّع).
const publishedWorksScore = (value, cfg = config) => {
  if (!Array.isArray(value)) return 0;
  const points = cfg.points.publicationScope;
  return value.reduce(
    (sum, row) => sum + Number(points[publicationScopeOf(row?.scope)] || 0),
    0,
  );
};

// التحكيم: دولي=1، محلي=0.5، رسالة=0.5، كتاب=0.5، لجنة ترقيات=1.
const reviewActivitiesScore = (value, cfg = config) => {
  if (!isPlainObject(value)) return 0;
  const points = cfg.points.reviewActivities;
  return (
    flagCount(value.isInternational) * points.international +
    flagCount(value.isLocal) * points.local +
    flagCount(value.isThesis) * points.thesis +
    flagCount(value.isBook) * points.book +
    flagCount(value.isPromotionCommittee) * points.promotionCommittee
  );
};

// المشروعات: رئيسي=2، مشارك=1، ممول جامعي=0.5.
const fundedResearchScore = (value, cfg = config) => {
  if (!isPlainObject(value)) return 0;
  const points = cfg.points.fundedResearch;
  return (
    flagCount(value.isMain) * points.main +
    flagCount(value.isParticipant) * points.participant +
    flagCount(value.isUni) * points.university +
    flagCount(value.isCenterOrLab) * points.centerOrLab
  );
};

// تحقيق وترجمة الكتب: 3 لكل كتاب (القائمة، أو القيمة المفردة دون احتساب مزدوج).
const bookTranslationsScore = (list, singleValue, cfg = config) => {
  const rows = Array.isArray(list) ? list.length : 0;
  const count = rows > 0 ? rows : flagCount(singleValue);
  return count * Number(cfg.points.bookTranslation || 0);
};

const combinedActivityScore = (
  { publishedWorks, reviewActivities, fundedResearch, bookTranslations, bookTranslation },
  cfg = config,
) =>
  clamp(
    publishedWorksScore(publishedWorks, cfg) +
      reviewActivitiesScore(reviewActivities, cfg) +
      fundedResearchScore(fundedResearch, cfg) +
      bookTranslationsScore(bookTranslations, bookTranslation, cfg),
    itemMax(
      "publishedWorks_reviewActivities_fundedResearch_bookTranslation",
      cfg,
    ),
  );

const activitySourceOf = (application, key) => {
  const activity = application?.scientificActivity;
  if (!isPlainObject(activity)) return undefined;
  if (activity[key] !== undefined) return activity[key];
  if (
    isPlainObject(activity.academicActivities) &&
    activity.academicActivities[key] !== undefined
  ) {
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

  const academic = application?.scientificActivity?.academicActivities;
  const publishedWorks = activitySourceOf(application, "publishedWorks");
  const reviewActivities = activitySourceOf(application, "reviewActivities");
  const fundedResearch = activitySourceOf(application, "fundedResearch");
  const bookTranslations = Array.isArray(academic?.bookTranslations)
    ? academic.bookTranslations
    : undefined;
  const bookTranslation = academic?.bookTranslation;
  if (
    publishedWorks !== undefined ||
    reviewActivities !== undefined ||
    fundedResearch !== undefined ||
    bookTranslations !== undefined ||
    bookTranslation !== undefined
  ) {
    scores[
      "publishedWorks_reviewActivities_fundedResearch_bookTranslation"
    ] = combinedActivityScore(
      {
        publishedWorks,
        reviewActivities,
        fundedResearch,
        bookTranslations,
        bookTranslation,
      },
      cfg,
    );
  }
  return scores;
};

// ── القسم (ج): الأنشطة الإدارية والمجتمعية ───────────────────────────────────

// الأنشطة المجتمعية: درجة لكل نشاط مختلف حسب نوعه، بسقف 20.
const communityActivitiesScore = (value, cfg = config) => {
  if (!Array.isArray(value)) return 0;
  const parentKey = normalizeTitleKey(ADMINISTRATIVE_POSITION_PARENT);
  const scored = new Set();
  for (const row of value) {
    const titles = Array.isArray(row?.title) ? row.title : [row?.title];
    for (const title of titles) {
      const key = normalizeTitleKey(title);
      if (!key || key === parentKey) continue;
      if (COMMUNITY_POINTS_BY_KEY.has(key)) scored.add(key);
    }
  }
  let total = 0;
  for (const key of scored) {
    total += COMMUNITY_POINTS_BY_KEY.get(key) || 0;
  }
  return clamp(total, cfg.limits.community.communityActivitiesSub);
};

// المناصب الإدارية: 5/4/3 حسب المنصب، بسقف 5 مهما تعددت.
const administrativePositionsScore = (value, cfg = config) => {
  if (!Array.isArray(value)) return 0;
  const titles = new Set();
  for (const row of value) {
    const list = Array.isArray(row?.title)
      ? row.title
      : [row?.title ?? row?.administrativePosition];
    for (const title of list) {
      const key = normalizeTitleKey(title);
      if (key) titles.add(key);
    }
  }
  let total = 0;
  for (const key of titles) {
    total += ADMIN_POSITION_POINTS_BY_KEY.get(key) || 0;
  }
  return clamp(total, cfg.limits.community.administrativePositions);
};

const deriveCommunityScores = (application, cfg = config) => {
  const activity = application?.scientificActivity;
  const scores = {};
  if (!isPlainObject(activity)) return scores;
  if (Array.isArray(activity.communityActivities)) {
    scores.communityActivitiesSub = communityActivitiesScore(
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

// ── تجميع التحكيم ─────────────────────────────────────────────────────────────

const cleanSubmittedRow = (item, limits) => {
  if (!item || typeof item !== "object") return null;
  const researchId = String(item.researchId || "").trim();
  if (!/^[0-9a-fA-F]{24}$/.test(researchId)) return null;
  const row = { researchId };
  if (isProvided(item.researchScore)) {
    row.researchScore = round2(clamp(item.researchScore, limits.researchScoreMax ?? 5));
  }
  if (isProvided(item.researcherRoleScore)) {
    row.researcherRoleScore = round2(
      clamp(item.researcherRoleScore, limits.researcherRoleScoreMax ?? 2),
    );
  }
  const note = typeof item.note === "string" ? item.note.trim().slice(0, 2000) : "";
  if (note) row.note = note;
  if (row.researchScore === undefined && row.researcherRoleScore === undefined) {
    return null;
  }
  return row;
};

const normalizeEvaluation = (
  input = {},
  application,
  config = require("./scoring"),
) => {
  const payload = isPlainObject(input) ? input : {};
  const limits = config.limits;
  const evaluation = {};

  // 1) صفوف الأبحاث: نبدأ بالمشتق من بيانات الطلب (المصدر الموثوق)، ثم نكمل
  // أي صف قديم غير قابل للاشتقاق بالدرجة المرسلة من المحكّم.
  const submittedCouncil = new Map();
  const submittedInternational = new Map();
  const submittedRows = new Map();
  for (const [arrayKey, target] of [
    ["councilApproved", submittedCouncil],
    ["researchScores", submittedInternational],
  ]) {
    for (const item of Array.isArray(payload[arrayKey]) ? payload[arrayKey] : []) {
      const row = cleanSubmittedRow(item, limits);
      if (!row) continue;
      target.set(row.researchId, row);
      submittedRows.set(row.researchId, row);
    }
  }

  const { council: councilEntries, international: internationalEntries } =
    applicationResearchEntries(application);
  const derivedRows = deriveResearchRows(application, config);
  const derivedCouncil = new Map(
    derivedRows.councilRows.map((row) => [row.researchId, row]),
  );
  const derivedInternational = new Map(
    derivedRows.internationalRows.map((row) => [row.researchId, row]),
  );

  const councilRows = [];
  const internationalRows = [];
  const used = new Set();
  const mergeRow = (entry, derived, submitted, target) => {
    const researchId = researchEntryId(entry);
    if (!researchId) return;
    if (derived) {
      target.push({
        researchId,
        ...derived,
        ...(submitted?.note ? { note: submitted.note } : {}),
      });
      used.add(researchId);
      return;
    }
    if (submitted) {
      target.push({ ...submitted, researchId });
      used.add(researchId);
    }
  };
  for (const entry of councilEntries) {
    const id = researchEntryId(entry);
    mergeRow(entry, derivedCouncil.get(id), submittedRows.get(id), councilRows);
  }
  for (const entry of internationalEntries) {
    const id = researchEntryId(entry);
    mergeRow(
      entry,
      derivedInternational.get(id),
      submittedRows.get(id),
      internationalRows,
    );
  }
  // صفوف مرسلة لا تقابلها أبحاث في الطلب (بيانات قديمة): تبقى كما هي.
  for (const [researchId, row] of submittedCouncil) {
    if (!used.has(researchId)) councilRows.push({ ...row });
  }
  for (const [researchId, row] of submittedInternational) {
    if (!used.has(researchId)) internationalRows.push({ ...row });
  }

  const hasSubmittedRows =
    Array.isArray(payload.councilApproved) || Array.isArray(payload.researchScores);
  if (hasSubmittedRows || councilRows.length || internationalRows.length) {
    evaluation.councilApproved = councilRows;
    evaluation.researchScores = internationalRows;
  }

  // 2) القسم (أ): تُشتق درجته من صفوف الأبحاث عند وجودها، وإلا تُقبل الدرجة
  // المرسلة بعد تطبيق السقف (توافق مع الطلبات القديمة).
  let publishing = clamp(payload.councilApprovedResearchScore, limits.publishing);
  if (councilRows.length + internationalRows.length > 0) {
    publishing = deriveResearchSectionScores({
      councilRows,
      internationalRows,
      application,
      config,
    }).total;
  }
  evaluation.councilApprovedResearchScore = publishing;

  // 3) القسم (ب): تُحسب بنوده من بيانات الطلب عند توفرها، وإلا تُقبل درجات
  // المحكّم بعد تطبيق سقف كل بند.
  const activity = { total: 0 };
  const derivedActivity = deriveScientificActivityScores(application, config);
  let activitySum = 0;
  for (const item of config.activityItems) {
    const derived = derivedActivity[item.key];
    const value =
      derived !== undefined
        ? clamp(derived, item.max)
        : clamp(payload.scientificActivity?.[item.key], item.max);
    activity[item.key] = round2(value);
    activitySum += value;
  }
  activity.total = clamp(activitySum, limits.activity.total);
  evaluation.scientificActivity = activity;

  // 4) القسم (ج).
  if (limits.community) {
    const communityLimits = limits.community;
    const derivedCommunity = deriveCommunityScores(application, config);
    const community =
      derivedCommunity.communityActivitiesSub !== undefined
        ? clamp(
            derivedCommunity.communityActivitiesSub,
            communityLimits.communityActivitiesSub,
          )
        : clamp(
            payload.communityActivities?.communityActivitiesSub,
            communityLimits.communityActivitiesSub,
          );
    const admin =
      derivedCommunity.administrativePositions !== undefined
        ? clamp(
            derivedCommunity.administrativePositions,
            communityLimits.administrativePositions,
          )
        : clamp(
            payload.communityActivities?.administrativePositions,
            communityLimits.administrativePositions,
          );
    evaluation.communityActivities = {
      communityActivitiesSub: round2(community),
      administrativePositions: round2(admin),
      total: clamp(community + admin, communityLimits.total),
    };
  }

  evaluation.finalScore = clamp(
    publishing +
      activity.total +
      (evaluation.communityActivities?.total || 0),
    limits.finalScore,
  );

  if (payload.notes && typeof payload.notes === "object" && !Array.isArray(payload.notes)) {
    const notes = {};
    for (const [key, value] of Object.entries(payload.notes)) {
      if (typeof value !== "string") continue;
      const text = value.trim().slice(0, 1000);
      if (text) notes[key] = text;
    }
    if (Object.keys(notes).length > 0) evaluation.notes = notes;
  }

  return evaluation;
};

// فحص ذاتي لسقوف الاستمارة: أ=35، ب=40، ج=25، والمجموع 100.
const assertTotals = () => {
  const L = config.limits;
  const activitySum = config.activityItems.reduce((sum, item) => sum + item.max, 0);
  const communitySum =
    L.community.communityActivitiesSub + L.community.administrativePositions;
  const total = L.publishing + L.activity.total + L.community.total;
  const ok =
    activitySum === L.activity.total &&
    communitySum === L.community.total &&
    total === L.finalScore;
  if (!ok) {
    throw new Error(
      `تناقض في سقوف استمارة التقديرية الإنسانية: أ=${L.publishing}، ب=${L.activity.total}، ج=${L.community.total}، النهائي=${L.finalScore}`,
    );
  }
  return {
    sectionA: L.publishing,
    sectionB: L.activity.total,
    sectionC: L.community.total,
    final: L.finalScore,
  };
};

assertTotals();

module.exports = config;
module.exports.clamp = clamp;
module.exports.round2 = round2;
module.exports.normalizeEvaluation = normalizeEvaluation;
module.exports.COUNCIL_TABLE = COUNCIL_TABLE;
module.exports.INTERNATIONAL_TABLE = INTERNATIONAL_TABLE;
module.exports.assertTotals = assertTotals;
module.exports.researchRowTotal = researchRowTotal;
module.exports.pickCountedResearchRows = pickCountedResearchRows;
module.exports.deriveResearchSectionScores = deriveResearchSectionScores;
module.exports.deriveResearchRows = deriveResearchRows;
module.exports.researchReferenceDate = researchReferenceDate;
module.exports.withinResearchWindow = withinResearchWindow;
module.exports.awardsGrantsPatentsScore = awardsGrantsPatentsScore;
module.exports.scientificBodyMembershipScore = scientificBodyMembershipScore;
module.exports.conferenceParticipationScore = conferenceParticipationScore;
module.exports.thesisSupervisionScore = thesisSupervisionScore;
module.exports.publishedWorksScore = publishedWorksScore;
module.exports.reviewActivitiesScore = reviewActivitiesScore;
module.exports.fundedResearchScore = fundedResearchScore;
module.exports.bookTranslationsScore = bookTranslationsScore;
module.exports.combinedActivityScore = combinedActivityScore;
module.exports.communityActivitiesScore = communityActivitiesScore;
module.exports.administrativePositionsScore = administrativePositionsScore;
module.exports.deriveScientificActivityScores = deriveScientificActivityScores;
module.exports.deriveCommunityScores = deriveCommunityScores;
