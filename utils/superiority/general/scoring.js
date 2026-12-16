const config = {
  key: "superiority",
  prizeTitle: "جائزة الجامعة للتفوق",
  sectorTitle: "العلوم (علوم اساسية وهندسية - علوم زراعية وبيطرية - علوم طبية)",

  maxResearches: 5,

  limits: {

    hindex: 20,
    citations: 15,
    scipScore: 35,

    quartile: 20,
    researchRole: 10,
    researchEvaluation: 30,

    // درجة البحث الواحد (Quartile) ودرجة دور الباحث الواحد.
    researchScoreMax: 4,
    researcherRoleScoreMax: 2,

    activity: {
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
  },

  publicationItems: [
    {
      key: "hindexScore",
      max: 20,
      label: "عدد H-index",
      hint: "بواقع درجة لكل H-index واحد، بحد أقصى 20 درجة",
    },
    {
      key: "citationsScore",
      max: 15,
      label: "معدل عدد الاستشهادات Citations",
      hint: "بواقع درجة لكل 50 استشهادًا، بحد أقصى 15 درجة",
    },
  ],

  // نقاط التصنيف ودور الباحث لكل بحث — القطاع العلمي فقط.
  quartilePoints: { q1: 4, q2: 3, q3: 2, q4: 1 },
  researcherRolePoints: {
    first_author: 2,
    corresponding_author: 1,
    other: 0.5,
  },

  researchItems: [
    {
      key: "quartileScore",
      max: 20,
      label: "تصنيف المجلة حسب سنة النشر وفق الربع في Quartile للبحث (WOS)",
      hint: "Q1=4، Q2=3، Q3=2، Q4=1، بحد أقصى 5 أبحاث و20 درجة",
    },
    {
      key: "researchRoleScore",
      max: 10,
      label: "دور الباحث (باحث وحيد / باحث مراسل / باحث مشارك)",
      hint: "الباحث الوحيد=2، الباحث المراسل=1، الباحث المشارك=0.5، بحد أقصى 10 درجات",
    },
  ],

  activityItems: [
    {
      key: "awardsGrantsPatents",
      kind: "awardsGrantsPatents",
      max: 6,
      label: "الجوائز والمنح وبراءات الاختراع",
      hint:
        "بواقع درجتين للجوائز وبراءات الاختراع والمنح العلمية الدولية، ودرجة واحدة للإقليمية، ونصف درجة للمحلية، ولا تُحتسب جوائز النشر العلمي الجامعية، وتستبعد براءات الاختراع في حالة عدم وجود اسم الجهة التي تم إجراء البراءة بها، بحد أقصى 6 درجات",
    },
    {
      key: "scientificBodyMembership",
      kind: "scientificBodyMembership",
      max: 4,
      label:
        "الانضمام لهيئات النشر الدولية أو عضوية الجمعيات العلمية المتخصصة الدولية",
      hint:
        "درجة واحدة لهيئة تحرير مجلة دولية مفهرسة في Scopus أو WOS، ودرجة واحدة لعضوية جمعية علمية متخصصة، ونصف درجة لهيئة تحرير مجلة علمية محلية، بحد أقصى 4 درجات",
    },
    {
      key: "conferenceParticipation",
      kind: "conferenceParticipation",
      max: 4,
      label: "المشاركة في المؤتمرات الدولية أو ورش العمل",
      hint:
        "درجة واحدة لحضور مؤتمر دولي مع إلقاء بحث، ونصف درجة لحضور مؤتمر محلي مع إلقاء بحث، ونصف درجة للمشاركة في تنظيم مؤتمر أو ورشة عمل أو رئاسة جلسات، بحد أقصى 4 درجات",
    },
    {
      key: "thesisSupervision",
      kind: "thesisSupervision",
      max: 4,
      label: "الإشراف على الرسائل العلمية",
      hint: "بواقع درجة لكل 3 رسائل ماجستير أو دكتوراه، بحد أقصى 4 درجات",
    },
    {
      key: "publishedWorks",
      kind: "publishedWorks",
      max: 3,
      label: "المؤلفات العلمية المنشورة بدور النشر الدولية",
      hint:
        "كتاب دولي=2، كتاب محلي=1، فصل من كتاب=0.5، بحث مراجعة=0.5، بحد أقصى 3 درجات",
    },
    {
      key: "reviewActivities",
      kind: "reviewActivities",
      max: 3,
      label:
        "التحكيم للمجلات العلمية المتخصصة والتحكيم الخارجي للرسائل العلمية وتحكيم الكتب المنشورة بدور نشر دولية",
      hint:
        "نصف درجة لكل تحكيم في مجلة مفهرسة في Scopus أو WOS، ونصف درجة لكل رسالة علمية أو كتاب، بحد أقصى 3 درجات",
    },
    {
      key: "fundedResearch",
      kind: "fundedResearch",
      max: 6,
      label: "الحصول على المشروعات البحثية الممولة أو إنشاء مراكز ومعامل بحثية بالجامعة",
      hint:
        "درجة واحدة كباحث رئيسي لمشروع ممول من الأكاديمية أو تمويل دولي، ونصف درجة كمشارك في مشروع ممول، ودرجتان لكل معمل أو مركز بحثي متخصص، بحد أقصى 6 درجات",
    },
    {
      key: "communityActivities",
      kind: "communityActivities",
      max: 5,
      label:
        "المشاركة في إعداد وتنفيذ البرامج الدراسية، المشاريع القومية، القوافل، عضوية لجان علمية، استشارات وخدمات مجتمعية، الاشتراك في جمعيات خيرية ومنظمات المجتمع المدني، أعمال إنسانية، أعمال الجودة، الأنشطة الجامعية، المناصب الإدارية",
      hint: "درجة لكل نشاط مختلف، بحد أقصى 5 درجات",
    },
  ],

  scoreInfo: {
    "scipScore.hindexScore": {
      label: "عدد H-index",
      hint: "بواقع درجة لكل H-index واحد، بحد أقصى 20 درجة",
    },
    "scipScore.citationsScore": {
      label: "معدل عدد الاستشهادات Citations",
      hint: "بواقع درجة لكل 50 استشهادًا، بحد أقصى 15 درجة",
    },
    "internationalResearchEvaluationScore.quartileScore": {
      label: "تصنيف المجلة حسب سنة النشر وفق الربع في Quartile للبحث (WOS)",
      hint: "Q1=4، Q2=3، Q3=2، Q4=1، بحد أقصى 5 أبحاث و20 درجة",
    },
    "internationalResearchEvaluationScore.researchRoleScore": {
      label: "دور الباحث (باحث وحيد / باحث مراسل / باحث مشارك)",
      hint: "الباحث الوحيد=2، الباحث المراسل=1، الباحث المشارك=0.5، بحد أقصى 10 درجات",
    },
    "scientificActivity.total": {
      label: "إجمالي النشاط العلمي",
      hint: "مجموع بنود النشاط العلمي الثمانية، بحد أقصى 35 درجة",
    },
    finalScore: {
      label: "الدرجة النهائية",
      hint: "مجموع أ + ب + ج، بحد أقصى 100 درجة",
    },
  },

  enums: {
    quartiles: ["q1", "q2", "q3", "q4"],
    quartileLabels: { q1: "Q1", q2: "Q2", q3: "Q3", q4: "Q4" },
    applicantRoles: ["first_author", "corresponding_author", "other"],
    applicantRoleLabels: {
      first_author: "باحث وحيد",
      corresponding_author: "باحث مراسل",
      other: "باحث مشارك",
    },
    publicationScopes: ["international", "local", "chapter", "review"],
    publicationScopeLabels: {
      international: "كتاب دولي",
      local: "كتاب محلي",
      chapter: "فصل من كتاب",
      review: "بحث مراجعة",
    },
    statusValues: ["draft", "pending", "under_review", "evaluated"],
  },
};

const defaultScoringConfig = config;
const activityItemOf = (key) => config.activityItems.find((item) => item.key === key);

const assertTotals = () => {
  const L = config.limits;
  const publicationSum = config.publicationItems.reduce((sum, item) => sum + item.max, 0);
  if (publicationSum !== L.scipScore) {
    throw new Error(
      `[scoringConfig.general] بنود النشر العلمي ${publicationSum} لا تساوي ${L.scipScore}`,
    );
  }
  const researchSum = config.researchItems.reduce((sum, item) => sum + item.max, 0);
  if (researchSum !== L.researchEvaluation) {
    throw new Error(
      `[scoringConfig.general] بنود تقييم الأبحاث ${researchSum} لا تساوي ${L.researchEvaluation}`,
    );
  }
  const activitySum = config.activityItems.reduce((sum, item) => sum + item.max, 0);
  if (activitySum !== L.activity.total) {
    throw new Error(
      `[scoringConfig.general] بنود النشاط العلمي ${activitySum} لا تساوي ${L.activity.total}`,
    );
  }
  const total =
    L.scipScore + L.researchEvaluation + L.activity.total;
  if (total !== L.finalScore) {
    throw new Error(`[scoringConfig.general] مجموع الأقسام ${total} لا يساوي ${L.finalScore}`);
  }
  return {
    sectionA: L.scipScore,
    sectionB: L.researchEvaluation,
    final: L.finalScore,
  };
};

assertTotals();

const EVALUATION_LIMITS = {
  scipScore: {
    total: config.limits.scipScore,
    ...Object.fromEntries(config.publicationItems.map((item) => [item.key, item.max])),
  },
  internationalResearchEvaluationScore: {
    total: config.limits.researchEvaluation,
    ...Object.fromEntries(config.researchItems.map((item) => [item.key, item.max])),
  },
  scientificActivity: {
    total: config.limits.activity.total,
    ...Object.fromEntries(config.activityItems.map((item) => [item.key, item.max])),
  },
  finalScore: config.limits.finalScore,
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

const keyOf = (value) =>
  String(value ?? "")
    .trim()
    .replace(/[أإآٱ]/g, "ا")
    .replace(/[ًٌٍَُِّْـ]/g, "")
    .replace(/[_-]+/g, " ")
    .toLowerCase();

const ROLE_ALIASES = new Map(
  [
    ["first_author", "first_author"],
    ["first author", "first_author"],
    ["single", "first_author"],
    ["single author", "first_author"],
    ["sole", "first_author"],
    ["sole author", "first_author"],
    ["author", "first_author"],
    ["باحث اول", "first_author"],
    ["الباحث الاول", "first_author"],
    ["باحث وحيد", "first_author"],
    ["وحيد", "first_author"],
    ["corresponding_author", "corresponding_author"],
    ["corresponding author", "corresponding_author"],
    ["باحث مراسل", "corresponding_author"],
    ["الباحث المراسل", "corresponding_author"],
    ["other", "other"],
    ["غير ذلك", "other"],
    ["مشارك", "other"],
    ["باحث مشارك", "other"],
    ["coauthor", "other"],
    ["co author", "other"],
  ].map(([alias, canonical]) => [keyOf(alias), canonical]),
);

const QUARTILE_ALIASES = new Map(
  [
    ["q1", "q1"],
    ["q 1", "q1"],
    ["1", "q1"],
    ["الربع الاول", "q1"],
    ["q2", "q2"],
    ["q 2", "q2"],
    ["2", "q2"],
    ["الربع الثاني", "q2"],
    ["q3", "q3"],
    ["q 3", "q3"],
    ["3", "q3"],
    ["الربع الثالث", "q3"],
    ["q4", "q4"],
    ["q 4", "q4"],
    ["4", "q4"],
    ["الربع الرابع", "q4"],
  ].map(([alias, canonical]) => [keyOf(alias), canonical]),
);

const normalizeRole = (value) => ROLE_ALIASES.get(keyOf(value)) || keyOf(value);
const normalizeQuartile = (value) => QUARTILE_ALIASES.get(keyOf(value)) || keyOf(value);

// درجة H-index = min(HIndex, 20).
const hIndexScore = (value, cfg = config) =>
  isProvided(value) ? clamp(Math.floor(Number(value)), cfg.limits.hindex) : 0;

// درجة الاقتباسات = min(floor(citations / 50), 15) — مجموعات كاملة من 50.
const citationsScore = (value, cfg = config) =>
  isProvided(value) ? clamp(Math.floor(Number(value) / 50), cfg.limits.citations) : 0;

// درجة البحث حسب Quartile: Q1=4، Q2=3، Q3=2، Q4=1.
const quartileScore = (value, cfg = config) => {
  const key = normalizeQuartile(value);
  const points = cfg.quartilePoints?.[key];
  return points === undefined ? 0 : clamp(points, cfg.limits.researchScoreMax);
};

// درجة دور الباحث: وحيد=2، مراسل=1، مشارك=0.5.
const researcherRoleScore = (value, cfg = config) => {
  const key = normalizeRole(value);
  const points = cfg.researcherRolePoints?.[key];
  return points === undefined ? 0 : clamp(points, cfg.limits.researcherRoleScoreMax);
};

// الإشراف على الرسائل: درجة لكل 3 رسائل، بحد أقصى 4.
const thesisSupervisionScore = (count, cfg = config) =>
  isProvided(count)
    ? clamp(Math.floor(Number(count) / 3), cfg.limits.activity.thesisSupervision)
    : 0;

const isValidResearchId = (value) =>
  /^[0-9a-fA-F]{24}$/.test(String(value ?? "").trim());

const yearOf = (entry) => {
  if (isProvided(entry?.publishYear)) return Math.floor(Number(entry.publishYear));
  if (isProvided(entry?.year)) return Math.floor(Number(entry.year));
  const raw = entry?.publishDate;
  if (!raw) return undefined;
  const date = raw instanceof Date ? raw : new Date(raw);
  return Number.isNaN(date.getTime()) ? undefined : date.getUTCFullYear();
};

const buildResearchRow = (entry, cfg) => {
  const rawQuartile = entry?.quartile;
  const rawRole = entry?.role ?? entry?.researcherRole;
  const quartile = normalizeQuartile(rawQuartile);
  const role = normalizeRole(rawRole);
  const hasQuartile = Object.prototype.hasOwnProperty.call(cfg.quartilePoints || {}, quartile);
  const hasRole = Object.prototype.hasOwnProperty.call(cfg.researcherRolePoints || {}, role);

  const researchScore = hasQuartile
    ? quartileScore(rawQuartile, cfg)
    : isProvided(entry?.researchScore)
      ? clamp(entry.researchScore, cfg.limits.researchScoreMax)
      : isProvided(entry?.score)
        ? clamp(entry.score, cfg.limits.researchScoreMax)
        : 0;

  const roleScore = hasRole
    ? researcherRoleScore(rawRole, cfg)
    : isProvided(entry?.researcherRoleScore)
      ? clamp(entry.researcherRoleScore, cfg.limits.researcherRoleScoreMax)
      : 0;

  const researchId = String(
    entry?._id || entry?.id || entry?.researchId || "",
  ).trim();
  const note =
    typeof entry?.note === "string" ? entry.note.trim().slice(0, 2000) : "";
  const publishYear = yearOf(entry);

  return {
    researchId,
    rawRole,
    quartile: hasQuartile ? quartile : "",
    role: hasRole ? role : "",
    researchScore: round2(researchScore),
    researcherRoleScore: round2(roleScore),
    ...(publishYear ? { publishYear } : {}),
    ...(note ? { note } : {}),
  };
};

const collectInputRows = (input = {}) => {
  const byId = new Map();
  const push = (raw) => {
    if (!raw || typeof raw !== "object") return;
    const researchId = String(raw.researchId || "").trim();
    if (!isValidResearchId(researchId)) return;
    byId.set(researchId, { ...raw, researchId });
  };
  if (Array.isArray(input.researchScores)) input.researchScores.forEach(push);
  if (Array.isArray(input.researchEvaluations)) input.researchEvaluations.forEach(push);
  return [...byId.values()];
};

const derivePublicationScores = (application, cfg = config) => {
  const publishing = application?.internationalPublishing || {};
  return {
    hindexScore: isProvided(publishing.hIndex)
      ? Math.min(hIndexScore(publishing.hIndex, cfg), cfg.publicationItems.find((i) => i.key === "hindexScore")?.max ?? cfg.limits.hindex)
      : null,
    citationsScore: isProvided(publishing.citations)
      ? Math.min(citationsScore(publishing.citations, cfg), cfg.publicationItems.find((i) => i.key === "citationsScore")?.max ?? cfg.limits.citations)
      : null,
  };
};

const toStoredResearchRow = (row) => ({
  ...(isValidResearchId(row.researchId) ? { researchId: row.researchId } : {}),
  researchScore: row.researchScore,
  researcherRoleScore: row.researcherRoleScore,
  ...(row.quartile ? { quartile: row.quartile } : {}),
  ...(row.role ? { role: row.role } : {}),
  ...(row.publishYear ? { publishYear: row.publishYear } : {}),
  ...(row.note ? { note: row.note } : {}),
});

const toResearchEvaluationRow = (row) => ({
  ...(isValidResearchId(row.researchId) ? { researchId: row.researchId } : {}),
  role: row.rawRole ?? row.role ?? "",
  quartile: row.quartile ? row.quartile.toUpperCase() : "",
  score: round2(row.researchScore + row.researcherRoleScore),
  ...(row.note ? { note: row.note } : {}),
});

const normalizeEvaluation = (input = {}, application, config = defaultScoringConfig) => {
  const L = config.limits;

  // أ- النشر العلمي الدولي: H-index ثم الاقتباسات. تُحسب من بيانات الطلب
  // (Scopus) إن وُجدت، وإلا تُقبل الدرجة المرسلة بعد تطبيق السقف.
  const publication = { total: 0 };
  const derivedPublication = derivePublicationScores(application, config);
  let publicationSum = 0;
  for (const item of config.publicationItems) {
    let value;
    if (item.key === "hindexScore" && derivedPublication.hindexScore !== null) {
      value = clamp(derivedPublication.hindexScore, item.max);
    } else if (item.key === "citationsScore" && derivedPublication.citationsScore !== null) {
      value = clamp(derivedPublication.citationsScore, item.max);
    } else {
      value = clamp(input.scipScore?.[item.key], item.max);
    }
    publication[item.key] = value;
    publicationSum += value;
  }
  publication.total = clamp(publicationSum, L.scipScore);

  // ب- التقييم العلمي للبحوث الدولية: أول 5 أبحاث فقط.
  const maxResearches = Number.isFinite(Number(config.maxResearches))
    ? Math.max(0, Math.floor(Number(config.maxResearches)))
    : 5;

  const applicationEntries = Array.isArray(application?.internationalResearchEvaluation)
    ? application.internationalResearchEvaluation
    : [];
  const applicationRows = applicationEntries
    .filter((entry) => entry && typeof entry === "object")
    .slice(0, maxResearches)
    .map((entry) => buildResearchRow(entry, config));

  const inputRows = collectInputRows(input)
    .slice(0, maxResearches)
    .map((row) => buildResearchRow(row, config));

  const hasClassification = (rows) =>
    rows.some((row) => row.researchScore > 0 || row.researcherRoleScore > 0);

  // صفوف المحكّم لها الأولوية، وتُستكمل من بيانات الطلب عند غياب الدور/Quartile.
  const appById = new Map(
    applicationRows
      .filter((row) => isValidResearchId(row.researchId))
      .map((row) => [row.researchId, row]),
  );

  let countedRows = null;
  if (inputRows.length > 0) {
    const merged = inputRows.map((row, index) => {
      const fallback =
        (isValidResearchId(row.researchId) && appById.get(row.researchId)) ||
        applicationRows[index] ||
        null;
      if (!fallback) return row;
      const hasQ = Object.prototype.hasOwnProperty.call(
        config.quartilePoints || {},
        row.quartile,
      );
      const hasR = Object.prototype.hasOwnProperty.call(
        config.researcherRolePoints || {},
        row.role,
      );
      return {
        ...row,
        researchId: row.researchId || fallback.researchId,
        rawRole: row.rawRole ?? fallback.rawRole,
        quartile: hasQ ? row.quartile : fallback.quartile,
        role: hasR ? row.role : fallback.role,
        researchScore: hasQ ? row.researchScore : fallback.researchScore,
        researcherRoleScore: hasR
          ? row.researcherRoleScore
          : fallback.researcherRoleScore,
        ...(row.publishYear
          ? { publishYear: row.publishYear }
          : fallback.publishYear
            ? { publishYear: fallback.publishYear }
            : {}),
        ...(row.note
          ? { note: row.note }
          : fallback.note
            ? { note: fallback.note }
            : {}),
      };
    });
    if (hasClassification(merged)) countedRows = merged;
  }
  if (!countedRows && hasClassification(applicationRows)) {
    countedRows = applicationRows;
  }

  const research = { total: 0 };
  let researchScores = null;
  let researchEvaluations = null;

  if (countedRows) {
    // نقل الملاحظات المرسلة على الصفوف إلى الصفوف المحسوبة.
    const notesById = new Map(
      inputRows.filter((row) => row.note).map((row) => [row.researchId, row.note]),
    );
    countedRows = countedRows.map((row) => {
      const note = row.note || (row.researchId ? notesById.get(row.researchId) : "");
      return note ? { ...row, note } : row;
    });

    research.quartileScore = clamp(
      countedRows.reduce((sum, row) => sum + row.researchScore, 0),
      L.quartile,
    );
    research.researchRoleScore = clamp(
      countedRows.reduce((sum, row) => sum + row.researcherRoleScore, 0),
      L.researchRole,
    );
    research.total = clamp(
      research.quartileScore + research.researchRoleScore,
      L.researchEvaluation,
    );

    const rowsWithId = countedRows.filter((row) => isValidResearchId(row.researchId));
    if (rowsWithId.length > 0) {
      researchScores = rowsWithId.map(toStoredResearchRow);
      researchEvaluations = rowsWithId.map(toResearchEvaluationRow);
    }
  } else {
    let researchSum = 0;
    for (const item of config.researchItems) {
      const value = clamp(
        input.internationalResearchEvaluationScore?.[item.key],
        item.max,
      );
      research[item.key] = value;
      researchSum += value;
    }
    research.total = clamp(researchSum, L.researchEvaluation);

    const rowsWithId = inputRows.filter((row) => isValidResearchId(row.researchId));
    if (rowsWithId.length > 0) {
      researchScores = rowsWithId.map(toStoredResearchRow);
      researchEvaluations = rowsWithId.map(toResearchEvaluationRow);
    }
  }

  // ج- النشاط العلمي: توزيع الدرجات على البنود مع سقف لكل بند. درجة
  // الإشراف تُحسب من عدد الرسائل إن توفر (درجة لكل 3 رسائل).
  const activity = { total: 0 };
  const supervision = application?.scientificActivity?.thesisSupervision?.isSupervised;
  const hasSupervisionCount =
    supervision &&
    supervision.active !== false &&
    isProvided(supervision.count);
  let activitySum = 0;
  for (const item of config.activityItems) {
    let value;
    if (item.key === "thesisSupervision" && hasSupervisionCount) {
      value = clamp(thesisSupervisionScore(supervision.count), item.max);
    } else {
      value = clamp(input.scientificActivity?.[item.key], item.max);
    }
    activity[item.key] = value;
    activitySum += value;
  }
  activity.total = clamp(activitySum, L.activity.total);

  const evaluation = {
    scipScore: publication,
    internationalResearchEvaluationScore: research,
    scientificActivity: activity,
    finalScore: clamp(
      publication.total + research.total + activity.total,
      L.finalScore,
    ),
  };

  if (researchScores) evaluation.researchScores = researchScores;
  if (researchEvaluations) evaluation.researchEvaluations = researchEvaluations;

  if (input.notes && typeof input.notes === "object" && !Array.isArray(input.notes)) {
    const notes = {};
    for (const [key, value] of Object.entries(input.notes)) {
      if (typeof value !== "string") continue;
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
module.exports.activityItemOf = activityItemOf;
module.exports.EVALUATION_LIMITS = EVALUATION_LIMITS;
module.exports.hIndexScore = hIndexScore;
module.exports.citationsScore = citationsScore;
module.exports.quartileScore = quartileScore;
module.exports.researcherRoleScore = researcherRoleScore;
module.exports.thesisSupervisionScore = thesisSupervisionScore;
module.exports.normalizeResearcherRole = normalizeRole;
module.exports.normalizeQuartile = normalizeQuartile;
module.exports.derivePublicationScores = derivePublicationScores;
