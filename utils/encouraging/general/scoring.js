const HINTS = require("../../../config/awardHints").forKey("encouraging", "general");
const { applyFieldScores } = require("../../../utils/evaluationScoring");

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

  publicationItems: HINTS.items("scipScore"),

  researchItems: HINTS.items("internationalResearchEvaluationScore"),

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

  activityItems: HINTS.items("scientificActivity"),

  scoreInfo: HINTS.scoreInfo(),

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

  // أ- النشر العلمي: درجات المحكّم المرسلة فقط.
  const publication = {};
  for (const item of config.publicationItems) {
    publication[item.key] = clamp(input.scipScore?.[item.key], item.max);
  }

  // ب- الأبحاث الدولية: درجات المحكّم المرسلة فقط + صفوف الأبحاث كما أرسلها.
  const research = {};
  for (const item of config.researchItems) {
    research[item.key] = clamp(
      input.internationalResearchEvaluationScore?.[item.key],
      item.max,
    );
  }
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
  }

  // ج- النشاط العلمي: درجات المحكّم المرسلة فقط.
  const activity = {};
  for (const item of config.activityItems) {
    activity[item.key] = clamp(input.scientificActivity?.[item.key], item.max);
  }

  const evaluation = {
    scipScore: publication,
    internationalResearchEvaluationScore: research,
    scientificActivity: activity,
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

  return applyFieldScores(evaluation, input, HINTS);
};

module.exports = config;
module.exports.clamp = clamp;
module.exports.normalizeEvaluation = normalizeEvaluation;
module.exports.assertTotals = assertTotals;
module.exports.activityItemOf = activityItemOf;
module.exports.EVALUATION_LIMITS = EVALUATION_LIMITS;
