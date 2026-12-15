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

  activityItems: [
    {
      key: "awardsGrantsPatents",
      kind: "awardsGrantsPatents",
      max: 7,
    },
    {
      key: "scientificBodyMembership",
      kind: "scientificBodyMembership",
      max: 7,
    },
    {
      key: "conferenceParticipation",
      kind: "conferenceParticipation",
      max: 7,
    },
    {
      key: "thesisSupervision",
      kind: "thesisSupervision",
      max: 7,
    },
    {
      key: "combinedGroupScore",
      kind: "combined",
      max: 7,
    },
    {
      key: "block6",
      kind: "communityCombined",
      max: 10,
    },
  ],

  scoreInfo: {
    councilApprovedResearchScore: {
      label: "النشر العلمي (أبحاث المجلس + الأبحاث الدولية)",
      hint: "أ-1 جدول أبحاث المجلس الأعلى (بحد أقصى 20 درجة / 4 أبحاث) + أ-2 جدول الأبحاث الدولية (بحد أقصى 35 درجة / 5 أبحاث)، لآخر 5 سنوات؛ درجة البحث + درجة دور الباحث: وحيد=2، مراسل=1، مشارك=0.5",
    },
    "scientificActivity.awardsGrantsPatents": {
      label: "الجوائز والمنح وبراءات الاختراع",
      hint: "عالمي=2، إقليمي=1، محلي=0.5، بحد أقصى 7",
    },
    "scientificActivity.scientificBodyMembership": {
      label: "الانضمام لهيئات النشر الدولية أو عضوية الجمعيات العلمية المتخصصة",
      hint: "هيئة تحرير مجلة دولية في Scopus/WOS=1، جمعية علمية متخصصة=0.5، بحد أقصى 7",
    },
    "scientificActivity.conferenceParticipation": {
      label: "المشاركة في المؤتمرات الدولية وورش العمل والمعارض الفنية",
      hint: "مؤتمر دولي بإلقاء بحث=1، محلي=0.5، تنظيم/رئاسة جلسات=0.5، المعارض الفنية=0.5، بحد أقصى 7",
    },
    "scientificActivity.thesisSupervision": {
      label: "الإشراف على الرسائل العلمية",
      hint: "درجة لكل رسالة ماجستير أو دكتوراه، بحد أقصى 7",
    },
    "scientificActivity.combinedGroupScore": {
      label:
        "مؤلفات علمية منشورة في دور نشر ودوريات - التحكيم الخارجي للرسائل والكتب - المشاركة في المشروعات البحثية الممولة وتحقيق وترجمة الكتب",
      hint: "كتاب دولي=2، محلي=1، فصل=1؛ تحكيم دولي أو لجان ترقيات=1، تحكيم محلي أو رسائل أو كتب=0.5؛ تحقيق وترجمة=3/كتاب؛ مشروع ممول=2/1/0.5؛ بحد أقصى 7",
    },
    "scientificActivity.block6": {
      label: "الأنشطة المجتمعية والمناصب الإدارية",
      hint: "برامج دراسية=2، مشاريع قومية=3، استشارات=2، برامج ذات مردود=2، جمعيات خيرية=2، أعمال إنشائية=2، مدير وحدة جودة=3، رئيس معيار=2، عضو معيار=1، أنشطة طلابية ومجتمعية=2، رئيس/نائب/مرموق=5، عميد/وكيل=4، رئيس قسم/مدير برنامج=3، بحد أقصى 10",
    },
    "scientificActivity.total": {
      label: "إجمالي الأنشطة العلمية والمجتمعية",
      hint: "مجموع بنود النشاط الستة، بحد أقصى 45",
    },
    finalScore: {
      label: "الدرجة النهائية",
      hint: "مجموع أ + ب، بحد أقصى 100",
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
      total: clamp(type + role, limits.total),
    };
  }

  const activity = { total: 0 };
  let activitySum = 0;
  for (const item of config.activityItems) {
    const value = clamp(input.scientificActivity?.[item.key], item.max);
    activity[item.key] = value;
    activitySum += value;
  }
  activity.total = clamp(activitySum, config.limits.activity.total);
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
      total: clamp(community + admin, limits.total),
    };
  }

  if (hasResearchRows) {
    const cleanResearchRows = (rows) => {
      const byId = new Map();
      for (const item of Array.isArray(rows) ? rows : []) {
        if (!item || typeof item !== "object") continue;
        const researchId = String(item.researchId || "").trim();
        if (!isValidResearchId(researchId)) continue;
        const row = { researchId };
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

    const councilIds = new Set(
      (Array.isArray(application?.councilApprovedResearch)
        ? application.councilApprovedResearch
        : []
      )
        .map((entry) => String(entry?._id || ""))
        .filter(Boolean),
    );
    const splitCouncil = mergedResearchRows.filter((row) =>
      councilIds.size > 0
        ? councilIds.has(String(row.researchId))
        : originById.get(row.researchId) === "council",
    );
    const splitInternational = mergedResearchRows.filter(
      (row) => !splitCouncil.includes(row),
    );

    evaluation.councilApproved = splitCouncil;
    evaluation.researchScores = splitInternational;

    const derived = deriveResearchSectionScores({
      councilRows: splitCouncil,
      internationalRows: splitInternational,
      application,
      config,
    });
    council = derived.councilScore;
    international = derived.internationalScore;
    evaluation.councilApprovedResearchScore = council;
    evaluation.internationalResearchScore = international;
  }

  evaluation.finalScore = clamp(
    council +
      international +
      (evaluation.internationalResearchEvaluationScore?.total || 0) +
      activity.total +
      (evaluation.communityActivities?.total || 0),
    config.limits.finalScore,
  );

  if (input.notes && typeof input.notes === 'object' && !Array.isArray(input.notes)) {
    const notes = {};
    for (const [key, value] of Object.entries(input.notes)) {
      if (typeof value !== 'string') continue;
      const text = value.trim().slice(0, 1000);
      if (text) notes[key] = text;
    }
    if (Object.keys(notes).length > 0) evaluation.notes = notes;
  }

  return evaluation;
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
