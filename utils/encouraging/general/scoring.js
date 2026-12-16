const config = {
  key: "encouraging",
  prizeTitle: "جائزة الجامعة التشجيعية",
  sectorTitle: "العلوم (علوم اساسية وهندسية - علوم زراعية وبيطرية - علوم طبية)",

  maxResearches: 5,

  limits: {

    hindex: 20,
    citations: 15,
    scipScore: 35,

    quartile: 25,
    researchRole: 10,
    researchEvaluation: 35,

    activity: {
      total: 30,
      awardsGrantsPatents: 5,
      scientificBodyMembership: 5,
      conferenceParticipation: 5,
      academicActivities: 5,
      fundedResearch: 5,
      communityActivities: 5,
    },
    finalScore: 100,
  },

  publicationItems: [
    {
      key: "hindexScore",
      max: 20,
      label: "عدد H-index",
      hint: "بواقع درجة ونصف لكل H-index واحد، بحد أقصى 20 درجة",
    },
    {
      key: "citationsScore",
      max: 15,
      label: "معدل عدد الاستشهادات Citations",
      hint: "بواقع درجة لكل 25 استشهادًا، بحد أقصى 15 درجة",
    },
  ],

  researchItems: [
    {
      key: "quartileScore",
      max: 25,
      label: "تصنيف المجلة حسب سنة النشر وفق الربع في Quartile للبحث (WOS)",
      hint: "Q1=5، Q2=4، Q3=3، Q4=2، بحد أقصى 5 أبحاث وبحد أقصى 25 درجة",
    },
    {
      key: "researchRoleScore",
      max: 10,
      label: "درجة دور الباحث",
      hint: "باحث وحيد=2، باحث مراسل=1، باحث مشارك=0.5، بحد أقصى 5 أبحاث وبحد أقصى 10 درجات",
    },
  ],

  // سقوف البحث الواحد والجدول المدمج الرسمي (درجة الربع + درجة دور الباحث).
  paperLimits: {
    quartilePoints: { q1: 5, q2: 4, q3: 3, q4: 2 },
    rolePoints: { sole_author: 2, corresponding_author: 1, co_author: 0.5 },
    maxPapers: 5,
    maxPaperScore: 5,
    maxRoleScore: 2,
  },
  combinedPaperTable: {
    q1: [7, 6, 5.5],
    q2: [6, 5, 4.5],
    q3: [5, 4, 3.5],
    q4: [4, 3, 2.5],
  },

  activityItems: [
    {
      key: "awardsGrantsPatents",
      kind: "awardsGrantsPatents",
      max: 5,
      label: "الجوائز وبراءات الاختراع والمنح وبرامج الاختراع",
      hint:
        "بواقع درجتين للجوائز وبراءات الاختراع والمنح وبرامج الاختراع الدولية، ودرجة واحدة للإقليمية، ونصف درجة للمحلية، ولا تُحتسب جوائز النشر العلمي الجامعية، وتستبعد براءات الاختراع في حالة عدم وجود اسم الجهة التي تم إجراء البراءة بها، بحد أقصى 5 درجات",
    },
    {
      key: "scientificBodyMembership",
      kind: "scientificBodyMembership",
      max: 5,
      label:
        "الانضمام لهيئات النشر الدولية أو عضوية الجمعيات العلمية المتخصصة",
      hint:
        "درجة واحدة في حالة الانضمام لهيئة تحرير مجلة دولية مفهرسة في Scopus أو WOS، ونصف درجة في حالة جميع الجمعيات المتخصصة، ونصف درجة في حالة الانضمام لهيئة تحرير مجلة علمية محلية، بحد أقصى 5 درجات",
    },
    {
      key: "conferenceParticipation",
      kind: "conferenceParticipation",
      max: 5,
      label: "المشاركة في المؤتمرات الدولية وورش العمل (آخر 5 سنوات)",
      hint:
        "درجة واحدة لحضور مؤتمر دولي، ونصف درجة لحضور مؤتمر محلي، ونصف درجة للمشاركة في تنظيم مؤتمر أو ورشة عمل أو رئاسة جلسات، بحد أقصى 5 درجات",
    },
    {
      key: "academicActivities",
      kind: "academicActivities",
      max: 5,
      label: "مؤلفات علمية نشرها في دور نشر دولية",
      hint:
        "كتاب دولي=2، كتاب محلي=1، فصل من كتاب=0.5، بحث مراجعة=0.5 + درجة لكل رسالتين ماجستير أو دكتوراه + نصف درجة لكل تحكيم في مجلة مفهرسة في Scopus أو WOS، بحد أقصى 5 درجات",
    },
    {
      key: "fundedResearch",
      kind: "fundedResearch",
      max: 5,
      label: "الحصول على المشروعات البحثية الممولة أو إنشاء مراكز ومعامل بحثية بالجامعة",
      hint:
        "درجة ونصف لباحث رئيسي لمشروع ممول من الأكاديمية أو تمويل دولي، ودرجة لباحث مشارك، ودرجة لكل معمل أو مركز بحثي متخصص، بحد أقصى 5 درجات",
    },
    {
      key: "communityActivities",
      kind: "communityActivities",
      max: 5,
      label:
        "المشاركة في إعداد وتنفيذ البرامج الدراسية، المشاريع القومية، برامج ذات مردود مجتمعي، القوافل، استشارات وخدمات مجتمعية، جمعيات خيرية ومنظمات المجتمع المدني، أعمال إنسانية، أعمال الجودة، الأنشطة الجامعية، المناصب الإدارية",
      hint: "درجة واحدة عن كل نشاط مختلف، بحد أقصى 5 درجات",
    },
  ],

  scoreInfo: {
    "scipScore.hindexScore": {
      label: "عدد H-index",
      hint: "بواقع درجة ونصف لكل H-index واحد، بحد أقصى 20 درجة",
    },
    "scipScore.citationsScore": {
      label: "معدل عدد الاستشهادات Citations",
      hint: "بواقع درجة لكل 25 استشهادًا، بحد أقصى 15 درجة",
    },
    "internationalResearchEvaluationScore.quartileScore": {
      label: "تصنيف المجلة حسب سنة النشر وفق الربع في Quartile للبحث (WOS)",
      hint: "Q1=5، Q2=4، Q3=3، Q4=2، بحد أقصى 5 أبحاث وبحد أقصى 25 درجة",
    },
    "internationalResearchEvaluationScore.researchRoleScore": {
      label: "درجة دور الباحث",
      hint: "باحث وحيد=2، باحث مراسل=1، باحث مشارك=0.5، بحد أقصى 5 أبحاث وبحد أقصى 10 درجات",
    },
    "scientificActivity.awardsGrantsPatents": {
      label: "الجوائز والمنح وبراءات الاختراع",
      hint: "درجتان للعالمية، ودرجة للإقليمية، ونصف درجة للمحلية (لا تُحتسب جوائز الجامعة للنشر العلمي)، بحد أقصى 5 درجات",
    },
    "scientificActivity.scientificBodyMembership": {
      label: "الانضمام لهيئات النشر الدولية وعضوية الجمعيات العلمية المتخصصة",
      hint: "درجة لهيئة تحرير مجلة دولية في Scopus أو WOS، ونصف درجة لهيئة تحرير مجلة محلية، ونصف درجة لعضوية الجمعيات العلمية المتخصصة، بحد أقصى 5 درجات",
    },
    "scientificActivity.conferenceParticipation": {
      label: "المشاركة في المؤتمرات الدولية وورش العمل",
      hint: "درجة لحضور مؤتمر دولي، ونصف درجة لحضور مؤتمر محلي، ونصف درجة لتنظيم مؤتمر أو ورشة أو رئاسة جلسات، بحد أقصى 5 درجات",
    },
    "scientificActivity.academicActivities": {
      label: "الإشراف على الرسائل ومؤلفات الكتب والتحكيم",
      hint: "درجة لكل رسالتين ماجستير أو دكتوراه، ودرجتان لكل كتاب دولي، ودرجة لكل كتاب محلي، ونصف درجة لكل فصل أو بحث مراجعة، ونصف درجة لكل تحكيم في مجلة دولية مفهرسة، بحد أقصى 5 درجات",
    },
    "scientificActivity.fundedResearch": {
      label: "المشروعات البحثية الممولة وإنشاء المراكز والمعامل",
      hint: "درجة ونصف لباحث رئيسي لمشروع ممول من الأكاديمية أو تمويل دولي، ودرجة لباحث مشارك، ودرجة لكل معمل أو مركز بحثي متخصص، بحد أقصى 5 درجات",
    },
    "scientificActivity.communityActivities": {
      label: "المشاركة المجتمعية والبرامج القومية والأنشطة الجامعية والمناصب الإدارية",
      hint: "درجة لكل نشاط مختلف، بحد أقصى 5 درجات",
    },
    "scientificActivity.total": {
      label: "إجمالي النشاط العلمي والمجتمعي",
      hint: "مجموع بنود النشاط العلمي والمجتمعي الستة، بحد أقصى 30 درجة",
    },
    finalScore: {
      label: "الدرجة النهائية",
      hint: "مجموع أ + ب + ج، بحد أقصى 100 درجة",
    },
  },

  enums: {
    quartiles: ["q1", "q2", "q3", "q4"],
    quartileLabels: { q1: "Q1", q2: "Q2", q3: "Q3", q4: "Q4" },
    applicantRoles: ["sole_author", "corresponding_author", "co_author"],
    applicantRoleLabels: {
      sole_author: "باحث وحيد",
      corresponding_author: "باحث مراسل",
      co_author: "باحث مشارك",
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
  const total = L.scipScore + L.researchEvaluation + L.activity.total;
  if (total !== L.finalScore) {
    throw new Error(`[scoringConfig.general] مجموع الأقسام ${total} لا يساوي ${L.finalScore}`);
  }
  // الجدول المدمج الرسمي: كل خلية = درجة الربع + درجة الدور.
  const roleOrder = ["sole_author", "corresponding_author", "co_author"];
  for (const q of Object.keys(config.paperLimits.quartilePoints)) {
    roleOrder.forEach((role, idx) => {
      const expected =
        config.paperLimits.quartilePoints[q] + config.paperLimits.rolePoints[role];
      const actual = config.combinedPaperTable?.[q]?.[idx];
      if (actual !== expected) {
        throw new Error(
          `[scoringConfig.general] خلية الجدول المدمج ${q}/${role}: ${actual} لا تساوي ${expected}`,
        );
      }
    });
  }
  if (L.quartile !== config.researchItems.find((i) => i.key === "quartileScore")?.max) {
    throw new Error("[scoringConfig.general] limits.quartile لا يطابق quartileScore.max");
  }
  if (L.researchRole !== config.researchItems.find((i) => i.key === "researchRoleScore")?.max) {
    throw new Error("[scoringConfig.general] limits.researchRole لا يطابق researchRoleScore.max");
  }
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

const normalizeEvaluation = (input = {}, application, config = defaultScoringConfig) => {
  void application;

  const L = config.limits;

  const publication = { total: 0 };
  let publicationSum = 0;
  for (const item of config.publicationItems) {
    const value = clamp(input.scipScore?.[item.key], item.max);
    publication[item.key] = value;
    publicationSum += value;
  }
  publication.total = clamp(publicationSum, L.scipScore);

  const research = { total: 0 };
  let researchSum = 0;
  for (const item of config.researchItems) {
    const value = clamp(input.internationalResearchEvaluationScore?.[item.key], item.max);
    research[item.key] = value;
    researchSum += value;
  }
  // صفوف الأبحاث لكل بحث: عند وجودها تُشتق درجتا القسم ب من الصفوف
  // (بسقفي 25 و10) بدل القيم المجمعة المرسلة، وتُحفظ الصفوف بسقوف البحث الواحد.
  let researchScores;
  if (Array.isArray(input.researchScores)) {
    const paper = config.paperLimits || { maxPaperScore: 5, maxRoleScore: 2, maxPapers: 5 };
    const seen = new Set();
    researchScores = [];
    for (const raw of input.researchScores.slice(0, paper.maxPapers)) {
      if (!raw || typeof raw !== "object") continue;
      const researchId = raw.researchId ? String(raw.researchId) : "";
      if (researchId && seen.has(researchId)) continue;
      if (researchId) seen.add(researchId);
      const row = {};
      if (researchId) row.researchId = researchId;
      if (raw.researchScore !== undefined && raw.researchScore !== null && raw.researchScore !== "") {
        row.researchScore = clamp(raw.researchScore, paper.maxPaperScore);
      }
      if (
        raw.researcherRoleScore !== undefined &&
        raw.researcherRoleScore !== null &&
        raw.researcherRoleScore !== ""
      ) {
        row.researcherRoleScore = clamp(raw.researcherRoleScore, paper.maxRoleScore);
      }
      const note = typeof raw.note === "string" ? raw.note.trim().slice(0, 2000) : "";
      if (note) row.note = note;
      if (
        row.researchScore !== undefined ||
        row.researcherRoleScore !== undefined ||
        row.note
      ) {
        researchScores.push(row);
      }
    }
    const qItem = config.researchItems.find((i) => i.key === "quartileScore");
    const rItem = config.researchItems.find((i) => i.key === "researchRoleScore");
    if (researchScores.length > 0) {
      research.quartileScore = clamp(
        researchScores.reduce((s, r) => s + (Number(r.researchScore) || 0), 0),
        qItem ? qItem.max : 25,
      );
      research.researchRoleScore = clamp(
        researchScores.reduce((s, r) => s + (Number(r.researcherRoleScore) || 0), 0),
        rItem ? rItem.max : 10,
      );
      researchSum = research.quartileScore + research.researchRoleScore;
    }
  }
  // استكمال صفوف الأبحاث الناقصة من بيانات الطلب: درجة الربع ودرجة دور الباحث
  // تُشتقان من تصنيف البحث ودوره في الطلب (نفس قيم الفرونت الافتراضية)، عشان
  // الدرجتان تدخلا كاملتين حتى لو الصف مبعوت ناقص أو مش مبعوت أصلًا.
  {
    const appEntries = Array.isArray(application?.internationalResearchEvaluation)
      ? application.internationalResearchEvaluation
      : [];
    const paperLimits = config.paperLimits || { maxPaperScore: 5, maxRoleScore: 2, maxPapers: 5 };
    if (appEntries.length) {
      const current = Array.isArray(researchScores) ? researchScores : [];
      const byId = new Map(current.map((r) => [String(r.researchId || ""), r]));
      const completed = [];
      appEntries.slice(0, paperLimits.maxPapers).forEach((entry, index) => {
        const rid = String(entry?._id || entry?.id || "").trim();
        let base = rid ? byId.get(rid) : undefined;
        if (!base && current[index] && !current[index].researchId) base = current[index];
        const row = { ...(base || {}) };
        if (rid && !row.researchId) row.researchId = rid;
        const q = String(entry?.quartile || "").trim().toLowerCase();
        const derivedQ = paperLimits.quartilePoints?.[q];
        const derivedR = paperLimits.rolePoints?.[String(entry?.researcherRole || "").trim()];
        if (row.researchScore === undefined && derivedQ !== undefined) row.researchScore = derivedQ;
        if (row.researcherRoleScore === undefined && derivedR !== undefined) row.researcherRoleScore = derivedR;
        if (row.researchScore !== undefined || row.researcherRoleScore !== undefined || row.note) {
          completed.push(row);
        }
      });
      for (const r of current) {
        if (
          r.researchId &&
          !appEntries.some((e) => String(e?._id || e?.id || "") === String(r.researchId))
        ) {
          completed.push(r);
        }
      }
      if (completed.length) {
        researchScores = completed;
        const qItem = config.researchItems.find((i) => i.key === "quartileScore");
        const rItem = config.researchItems.find((i) => i.key === "researchRoleScore");
        research.quartileScore = clamp(
          completed.reduce((s, r) => s + (Number(r.researchScore) || 0), 0),
          qItem ? qItem.max : 25,
        );
        research.researchRoleScore = clamp(
          completed.reduce((s, r) => s + (Number(r.researcherRoleScore) || 0), 0),
          rItem ? rItem.max : 10,
        );
        researchSum = research.quartileScore + research.researchRoleScore;
      }
    }
  }
  research.total = clamp(researchSum, L.researchEvaluation);

  const activity = { total: 0 };
  let activitySum = 0;
  for (const item of config.activityItems) {
    const value = clamp(input.scientificActivity?.[item.key], item.max);
    activity[item.key] = value;
    activitySum += value;
  }
  activity.total = clamp(activitySum, L.activity.total);

  const evaluation = {
    scipScore: publication,
    internationalResearchEvaluationScore: research,
    scientificActivity: activity,
    finalScore: clamp(publication.total + research.total + activity.total, L.finalScore),
  };
  if (researchScores) evaluation.researchScores = researchScores;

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
