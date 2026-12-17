const HINTS = require("../../../config/awardHints").forKey("superiority", "human");
const {
  applyFieldScores,
  readResearchDisplayRows,
  readRowDisplayMeta,
} = require("../../../utils/evaluationScoring");

const config = {
  key: "superiority",
  prizeTitle: "جائزة الجامعة للتفوق",
  limits: {

    councilCap: 20,
    internationalCap: 35,

    publishing: 55,
    researchEvaluation: null,

    // شكل الاستمارة الجديد: 4 أبحاث مجلس كحد أقصى، و5 أبحاث دولية كحد أقصى،
    // ونافذة احتساب 5 سنوات من تاريخ تقديم الطلب.
    councilMaxResearches: 4,
    internationalMaxResearches: 5,
    researchYearsWindow: 5,

    activity: { total: 45 },

    community: null,
    finalScore: 100,
    researchScoreMax: 5,
    researcherRoleScoreMax: 2,
  },

  activityItems: HINTS.items("scientificActivity"),

  scoreInfo: HINTS.scoreInfo(),

};

"use strict";

const clamp = (value, max) => {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return 0;
  return max === undefined ? n : Math.min(n, max);
};

const round2 = (value) => Math.round((Number(value) || 0) * 100) / 100;

const isValidResearchId = (value) =>
  /^[0-9a-fA-F]{24}$/.test(String(value ?? "").trim());

const researchRowTotal = (row) =>
  (Number(row?.researchScore) || 0) + (Number(row?.researcherRoleScore) || 0);

const entriesById = (entries) => {
  const map = new Map();
  for (const entry of Array.isArray(entries) ? entries : []) {
    const id = String(entry?._id || entry?.id || "").trim();
    if (id) map.set(id, entry);
  }
  return map;
};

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
// الأقدم من نافذة 5 سنوات من تاريخ التقديم، ثم يرجع الصفوف المختارة فقط.
const pickCountedResearchRows = (
  rows,
  { max, entries, application, years } = {},
) => {
  const list = (Array.isArray(rows) ? rows : []).map((row, index) => ({
    row,
    index,
    total: researchRowTotal(row),
  }));
  const reference = researchReferenceDate(application);
  const byId = entriesById(entries);
  const windowYears = Number.isFinite(years) && years > 0 ? years : null;
  const eligible = list.filter(({ row }) => {
    const entry = byId.get(String(row?.researchId || ""));
    if (!entry) return true;
    return windowYears === null
      ? true
      : withinResearchWindow(entry.publishDate, reference, windowYears);
  });
  eligible.sort((a, b) => b.total - a.total || a.index - b.index);
  const limit = Number.isFinite(max) && max > 0 ? max : eligible.length;
  return eligible.slice(0, limit).map((item) => item.row);
};

// يحسب درجتي القسم (أ) من صفوف الأبحاث: أ-1 أبحاث المجلس (20 / 4 أبحاث)
// وأ-2 الأبحاث الدولية (35 / 5 أبحاث)، مع تطبيق سقف كل قسم.
const deriveResearchSectionScores = ({
  councilRows,
  internationalRows,
  application,
  config: scoringConfig = config,
} = {}) => {
  const limits = scoringConfig?.limits || config.limits;
  const years = limits.researchYearsWindow;
  const countedCouncil = pickCountedResearchRows(councilRows, {
    max: limits.councilMaxResearches,
    entries: application?.councilApprovedResearch,
    application,
    years,
  });
  const countedInternational = pickCountedResearchRows(internationalRows, {
    max: limits.internationalMaxResearches,
    entries: application?.internationalResearchEvaluation,
    application,
    years,
  });
  return {
    councilScore: clamp(
      countedCouncil.reduce((sum, row) => sum + researchRowTotal(row), 0),
      limits.councilCap ?? limits.publishing,
    ),
    internationalScore: clamp(
      countedInternational.reduce((sum, row) => sum + researchRowTotal(row), 0),
      limits.internationalCap ?? limits.publishing,
    ),
    councilRows: countedCouncil,
    internationalRows: countedInternational,
  };
};

const normalizeEvaluation = (
  input = {},
  application,
  config = require("./scoring"),
) => {

  const councilCap = config.limits.councilCap ?? config.limits.publishing;
  const internationalCap = config.limits.internationalCap ?? config.limits.publishing;
  const hasResearchRows =
    Array.isArray(input.councilApproved) || Array.isArray(input.researchScores);
  let council = clamp(input.councilApprovedResearchScore, councilCap);
  let international = clamp(input.internationalResearchScore, internationalCap);
  const evaluation = {
    councilApprovedResearchScore: council,
    internationalResearchScore: international,
  };

  if (config.limits.researchEvaluation) {
    const limits = config.limits.researchEvaluation;
    const type = clamp(
      input.internationalResearchEvaluationScore?.researchTypeScore,
      limits.researchTypeScore,
    );
    const role = clamp(
      input.internationalResearchEvaluationScore?.researchRoleScore,
      limits.researchRoleScore,
    );
    evaluation.internationalResearchEvaluationScore = {
      researchTypeScore: type,
      researchRoleScore: role,
    };
  }

  const activity = {};
  for (const item of config.activityItems) {
    const value = clamp(input.scientificActivity?.[item.key], item.max);
    activity[item.key] = value;
  }
  evaluation.scientificActivity = activity;

  if (config.limits.community) {
    const limits = config.limits.community;
    const community = clamp(
      input.communityActivities?.communityActivitiesSub,
      limits.communityActivitiesSub,
    );
    const admin = clamp(
      input.communityActivities?.administrativePositions,
      limits.administrativePositions,
    );
    evaluation.communityActivities = {
      communityActivitiesSub: community,
      administrativePositions: admin,
    };
  }

  if (hasResearchRows) {
    const cleanResearchRows = (rows) => {
      const byId = new Map();
      for (const item of Array.isArray(rows) ? rows : []) {
        if (!item || typeof item !== "object") continue;
        const researchId = String(item.researchId || "").trim();
        if (!isValidResearchId(researchId)) continue;
        // بيانات العرض المرسلة مع الصف تُحفظ معه (الدور، الربع، درجة المجلس،
        // التخصص، درجة الصف) بدل أن تُقصّ عند التحقق.
        const row = { researchId, ...readRowDisplayMeta(item) };
        if (item.researchScore !== null && item.researchScore !== undefined && item.researchScore !== "") {
          row.researchScore = round2(clamp(item.researchScore, config.limits.researchScoreMax ?? 5));
        }
        const roleScore = item.researcherRoleScore;
        if (roleScore !== null && roleScore !== undefined && roleScore !== "") {
          row.researcherRoleScore = round2(clamp(roleScore, config.limits.researcherRoleScoreMax ?? 2));
        }
        const note = typeof item.note === "string" ? item.note.trim().slice(0, 2000) : "";
        if (note) row.note = note;
        if (row.researchScore !== undefined || row.researcherRoleScore !== undefined) {
          byId.set(researchId, row);
        }
      }
      return [...byId.values()];
    };
    const councilInputRows = cleanResearchRows(input.councilApproved);
    const internationalInputRows = cleanResearchRows(input.researchScores);
    const mergedById = new Map();
    const originById = new Map();
    for (const row of councilInputRows) {
      mergedById.set(row.researchId, row);
      originById.set(row.researchId, "council");
    }
    for (const row of internationalInputRows) {
      mergedById.set(row.researchId, row);
      originById.set(row.researchId, "international");
    }
    const mergedResearchRows = [...mergedById.values()];

    // صفوف المحكّم المرسلة فقط. لا تُستكمل أي درجة أو صف من بيانات الطلب —
    // ما لم يدخله المحكّم يبقى صفراً.
    const completedResearchRows = mergedResearchRows;

    const councilIds = new Set(
      (Array.isArray(application?.councilApprovedResearch)
        ? application.councilApprovedResearch
        : []
      )
        .map((entry) => String(entry?._id || ""))
        .filter(Boolean),
    );
    const splitCouncil = completedResearchRows.filter((row) =>
      councilIds.size > 0
        ? councilIds.has(String(row.researchId))
        : originById.get(row.researchId) === "council",
    );
    const splitInternational = completedResearchRows.filter(
      (row) => !splitCouncil.includes(row),
    );

    evaluation.councilApproved = splitCouncil;
    evaluation.researchScores = splitInternational;

    evaluation.councilApproved = splitCouncil;
    evaluation.researchScores = splitInternational;
  }
  // صفوف عرض الأبحاث (الدور/الربع/درجة المجلس/التخصص/الدرجة) تُحفظ كما
  // أرسلها المحكّم وبترتيبها، فتعود إلى الشاشة عند إعادة فتح التقييم. لا
  // تدخل في أي درجة: الدرجات تُجمع من councilApproved/researchScores وحدها.
  const displayRows = readResearchDisplayRows(
    input.researchEvaluations,
    (config.limits.researchScoreMax ?? 5) + (config.limits.researcherRoleScoreMax ?? 2),
  );
  if (displayRows.length) evaluation.researchEvaluations = displayRows;

  // لا تُحسب أي درجات إجمالية أو نهائية تلقائيًا.

  if (input.notes && typeof input.notes === 'object' && !Array.isArray(input.notes)) {
    const notes = {};
    for (const [key, value] of Object.entries(input.notes)) {
      if (typeof value !== 'string') continue;
      const text = value.trim().slice(0, 1000);
      if (text) notes[key] = text;
    }
    if (Object.keys(notes).length > 0) evaluation.notes = notes;
  }

  return applyFieldScores(evaluation, input, HINTS);
};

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
    // مشارك = درجة البحث + 0.5 (بدل 0 في الاستمارة القديمة).
    "مشارك": { true: 5.5, false: 4.5 },
  },
  q2: {
    "وحيد": { true: 6, false: 5 },
    "مراسل": { true: 5, false: 4 },
    "مشارك": { true: 4.5, false: 3.5 },
  },
  q3: {
    "وحيد": { true: 5, false: 4 },
    "مراسل": { true: 4, false: 3 },
    "مشارك": { true: 3.5, false: 2.5 },
  },
  q4: {
    "وحيد": { true: 4, false: 3 },
    "مراسل": { true: 3, false: 2 },
    "مشارك": { true: 2.5, false: 1.5 },
  },
};

// فحص ذاتي لسقوف الاستمارة الجديدة: القسم أ=55 (20+35)، القسم ب=45،
// والمجموع 100. يُستخدم في الاختبارات ولا يغيّر أي بيانات.
const assertTotals = () => {
  const councilSum = config.limits.councilCap;
  const internationalSum = config.limits.internationalCap;
  const sectionA = councilSum + internationalSum;
  const sectionB = config.limits.activity.total;
  const final = config.limits.finalScore;
  const expectedSectionB = config.activityItems.reduce((sum, item) => sum + item.max, 0);
  const ok =
    sectionA === config.limits.publishing &&
    sectionB === expectedSectionB &&
    final === sectionA + sectionB;
  if (!ok) {
    throw new Error(
      `تناقض في سقوف استمارة التفوق الإنساني: أ=${sectionA}، ب=${sectionB}، النهائي=${final}`,
    );
  }
  return { sectionA, sectionB, final };
};

module.exports = config;
module.exports.clamp = clamp;
module.exports.normalizeEvaluation = normalizeEvaluation;
module.exports.COUNCIL_TABLE = COUNCIL_TABLE;
module.exports.INTERNATIONAL_TABLE = INTERNATIONAL_TABLE;
module.exports.researchRowTotal = researchRowTotal;
module.exports.pickCountedResearchRows = pickCountedResearchRows;
module.exports.deriveResearchSectionScores = deriveResearchSectionScores;
module.exports.researchReferenceDate = researchReferenceDate;
module.exports.withinResearchWindow = withinResearchWindow;
module.exports.assertTotals = assertTotals;
