// السقوف تُقرأ من مخططات Mongoose نفسها (validators من نوع max) حتى لا تنفصل عن مخططات التحكيم الحالية،
// والإجماليات تُعاد حسابها هنا دائمًا ولا يُوثق بأي إجمالي مرسل من العميل.

const GROUP_LABELS = {
  scipScore: "النشر العلمي الدولي",
  internationalResearchEvaluationScore: "تقييم الأبحاث الدولية",
  scientificActivity: "النشاط العلمي والمجتمعي",
  communityActivity: "النشاط المجتمعي والإداري",
  communityActivities: "النشاط المجتمعي والإداري",
  councilApprovedResearchScore: "أبحاث المجلس الأعلى للجامعات",
  internationalResearchScore: "أبحاث منشورة في مجلات دولية",
  researchScores: "درجات الأبحاث",
  councilApproved: "درجات أبحاث المجلس المعتمدة",
};

const LEAF_LABELS = {
  total: "الإجمالي",
  hindexScore: "عدد H-index",
  citationsScore: "معدل عدد الاستشهادات Citations",
  quartileScore: "تصنيف المجلة حسب الربع Quartile",
  researchRoleScore: "درجة دور الباحث",
  researchTypeScore: "درجة نوع البحث",
  researchScore: "درجة البحث",
  researcherRoleScore: "درجة دور الباحث",
  communityActivitySub: "الأنشطة المجتمعية",
  communityActivitiesSub: "الأنشطة المجتمعية",
  administrativePositions: "المناصب الإدارية",
  finalScore: "الدرجة النهائية",
};

const RESEARCH_ROW_LEAVES = ["researchScore", "researcherRoleScore"];
const RESEARCH_ARRAY_KEYS = ["researchScores", "councilApproved"];
const SCALAR_KEYS = ["councilApprovedResearchScore", "internationalResearchScore"];

// تركيبات القطاع العام ذات قسم «تقييم الأبحاث الدولية» المجمّع: صفوف الأبحاث
// لكل بحث (درجة البحث + درجة دور الباحث) تُغذّي بندَي القسم المجمّعَين.
const GENERAL_RESEARCH_ENTRIES = ["superiority-general", "encouraging-general"];
const GENERAL_RESEARCH_MAP = {
  researchScore: "internationalResearchEvaluationScore.quartileScore",
  researcherRoleScore: "internationalResearchEvaluationScore.researchRoleScore",
};

const round2 = (value) => Math.round((Number(value) || 0) * 100) / 100;

const buildRegistry = () => [
  {
    key: "appreciation-general",
    Evaluation: require("../models/appreciation/general/evaluation"),
    Application: require("../models/appreciation/general/application"),
    scoring: require("../utils/appreciation/general/scoring"),
  },
  {
    key: "appreciation-human",
    Evaluation: require("../models/appreciation/human/evaluation"),
    Application: require("../models/appreciation/human/application"),
    scoring: require("../utils/appreciation/human/scoring"),
  },
  {
    key: "encouraging-general",
    Evaluation: require("../models/encouraging/general/evaluation"),
    Application: require("../models/encouraging/general/application"),
    scoring: require("../utils/encouraging/general/scoring"),
  },
  {
    key: "encouraging-human",
    Evaluation: require("../models/encouraging/human/evaluation"),
    Application: require("../models/encouraging/human/application"),
    scoring: require("../utils/encouraging/human/scoring"),
  },
  {
    key: "superiority-general",
    Evaluation: require("../models/superiority/general/evaluation"),
    Application: require("../models/superiority/general/application"),
    scoring: require("../utils/superiority/general/scoring"),
  },
  {
    key: "superiority-human",
    Evaluation: require("../models/superiority/human/evaluation"),
    Application: require("../models/superiority/human/application"),
    scoring: require("../utils/superiority/human/scoring"),
  },
];

let cachedRegistry = null;
const getRegistry = () => {
  if (!cachedRegistry) cachedRegistry = buildRegistry();
  return cachedRegistry;
};

const maxOfPath = (schema, pathName) => {
  const p = schema && typeof schema.path === "function" ? schema.path(pathName) : null;
  if (!p || p.instance !== "Number") return null;
  const validator = (p.validators || []).find((v) => v.type === "max");
  return validator ? validator.max : null;
};

// خريطة سقوف كل مسار رقمي في كائن التحكيم + سقوف صفوف الأبحاث لكل مصفوفة.
const buildMaxMap = (Evaluation) => {
  const leaves = {};
  const rows = {};
  const evalPath = Evaluation.schema.path("evaluation");
  const evalSchema = evalPath && evalPath.schema;
  if (!evalSchema) return { leaves, rows };
  for (const pathName of Object.keys(evalSchema.paths || {})) {
    const max = maxOfPath(evalSchema, pathName);
    if (max !== null && max !== undefined) leaves[pathName] = max;
  }
  for (const arrayKey of RESEARCH_ARRAY_KEYS) {
    const arrayPath = evalSchema.path(arrayKey);
    const casterSchema = arrayPath && arrayPath.schema;
    if (!casterSchema) continue;
    rows[arrayKey] = {};
    for (const leaf of RESEARCH_ROW_LEAVES) {
      const max = maxOfPath(casterSchema, leaf);
      if (max !== null && max !== undefined) rows[arrayKey][leaf] = max;
    }
  }
  return { leaves, rows };
};

const labelFor = (scoring, pathName) => {
  const info = scoring && scoring.scoreInfo && scoring.scoreInfo[pathName];
  if (info && info.label) return info.label;
  const leaf = String(pathName).split(".").pop();
  return LEAF_LABELS[leaf] || leaf;
};

const hintFor = (scoring, pathName) => {
  const info = scoring && scoring.scoreInfo && scoring.scoreInfo[pathName];
  return (info && info.hint) || null;
};

const isGeneralResearchEntry = (entry, leaves) =>
  Boolean(entry) &&
  GENERAL_RESEARCH_ENTRIES.includes(entry.key) &&
  leaves &&
  leaves[GENERAL_RESEARCH_MAP.researchScore] !== undefined &&
  leaves[GENERAL_RESEARCH_MAP.researcherRoleScore] !== undefined;

// مجموعتا درجتي الأبحاث من كائن تحكيم مخزّن (لعرضهما في القائمة): مجموع
// درجتي كل صفوف الأبحاث إن وُجدت، وإلا بندا قسم الأبحاث المجمّعان.
const researchSubtotals = () => ({
  researchScoreTotal: null,
  researcherRoleScoreTotal: null,
});

// مجموعات قابلة للعرض/التحرير من كائن تحكيم مخزّن: مجموعات كائنات بإجمالي،
// قيم مفردة، وصفوف أبحاث. كل مجموعة ترجع notes (ملاحظات البنود/القسم من
// evaluation.notes) وأي قيمة مفردة مشتقة من صفوف أبحاث ترجع derivedFrom.
// للقطاع العام (التفوق/التشجيعية): صفوف الأبحاث تُبنى من أبحاث الطلب نفسه
// (application.internationalResearchEvaluation) مع درجاتها المخزّنة إن وُجدت.
const buildGroups = (evaluation = {}, entry, application) => {
  const ev = evaluation && typeof evaluation === "object" ? evaluation : {};
  const { leaves, rows } = buildMaxMap(entry.Evaluation);
  const scoring = entry.scoring;
  const groups = [];
  const allNotes =
    ev.notes && typeof ev.notes === "object" && !Array.isArray(ev.notes) ? ev.notes : {};
  const noteOf = (key) => {
    const value = allNotes[key];
    return typeof value === "string" && value.trim() ? value.trim() : null;
  };

  const groupKeys = [];
  for (const pathName of Object.keys(leaves)) {
    const groupKey = pathName.includes(".") ? pathName.split(".")[0] : pathName;
    if (groupKey !== "finalScore" && !groupKeys.includes(groupKey)) groupKeys.push(groupKey);
  }

  for (const groupKey of groupKeys) {
    if (SCALAR_KEYS.includes(groupKey)) {
      const scalarNotes = {};
      const scalarNote = noteOf(groupKey);
      if (scalarNote) scalarNotes[groupKey] = scalarNote;
      const derivedFrom = null;
      groups.push({
        key: groupKey,
        kind: "scalar",
        label: (scoring && scoring.scoreInfo && scoring.scoreInfo[groupKey] &&
          scoring.scoreInfo[groupKey].label) || GROUP_LABELS[groupKey] || groupKey,
        hint: hintFor(scoring, groupKey),
        value: ev[groupKey] ?? null,
        max: leaves[groupKey] ?? null,
        notes: scalarNotes,
        ...(derivedFrom ? { derivedFrom } : {}),
      });
      continue;
    }
    const items = [];
    let total = ev[groupKey] && typeof ev[groupKey] === "object" ? ev[groupKey].total ?? null : null;
    for (const pathName of Object.keys(leaves)) {
      if (!pathName.startsWith(`${groupKey}.`)) continue;
      const leaf = pathName.slice(groupKey.length + 1);
      if (leaf === "total") continue;
      items.push({
        path: pathName,
        key: leaf,
        label: labelFor(scoring, pathName),
        hint: hintFor(scoring, pathName),
        value: ev[groupKey] && typeof ev[groupKey] === "object" ? ev[groupKey][leaf] ?? null : null,
        max: leaves[pathName],
      });
    }
    if (items.length === 0) continue;
    const groupNotes = {};
    const sectionNote = noteOf(groupKey);
    if (sectionNote) groupNotes[groupKey] = sectionNote;
    for (const item of items) {
      const itemNote = noteOf(item.path);
      if (itemNote) groupNotes[item.path] = itemNote;
    }
    groups.push({
      key: groupKey,
      kind: "object",
      label: GROUP_LABELS[groupKey] || groupKey,
      total,
      totalMax: leaves[`${groupKey}.total`] ?? null,
      items,
      notes: groupNotes,
    });
  }

  const generalResearch = isGeneralResearchEntry(entry, leaves);
  const appResearches =
    generalResearch && Array.isArray(application && application.internationalResearchEvaluation)
      ? application.internationalResearchEvaluation
      : [];
  const rowIdOf = (raw) => String((raw && (raw.researchId || raw._id)) || "");
  for (const arrayKey of RESEARCH_ARRAY_KEYS) {
    const storedRows = Array.isArray(ev[arrayKey]) ? ev[arrayKey] : null;
    const useAppRows = arrayKey === "researchScores" && appResearches.length > 0;
    if (!storedRows && !useAppRows) continue;
    const rowMaxes = rows[arrayKey] || {};
    const rowsNotes = {};
    const sectionNote = noteOf(arrayKey);
    if (sectionNote) rowsNotes[arrayKey] = sectionNote;
    const storedById = new Map((storedRows || []).map((row) => [rowIdOf(row), row]));
    const baseIds = useAppRows
      ? [
          ...appResearches.map((raw) => rowIdOf(raw)).filter(Boolean),
          ...(storedRows || []).map((raw) => rowIdOf(raw)).filter((id) => id && !appResearches.some((raw) => rowIdOf(raw) === id)),
        ]
      : (storedRows || []).map((raw) => rowIdOf(raw));
    groups.push({
      key: arrayKey,
      kind: "researchRows",
      label: GROUP_LABELS[arrayKey] || arrayKey,
      rowMaxes,
      notes: rowsNotes,
      ...(generalResearch && arrayKey === "researchScores"
        ? { mapsTo: { ...GENERAL_RESEARCH_MAP } }
        : {}),
      rows: baseIds
        .filter(Boolean)
        .map((researchId) => {
          const row = storedById.get(researchId);
          const researchScore = row && row.researchScore != null ? row.researchScore : null;
          const researcherRoleScore =
            row && row.researcherRoleScore != null ? row.researcherRoleScore : null;
          return {
            researchId,
            researchScore,
            researcherRoleScore,
            note: (row && row.note) || "",
            rowTotal: null,
          };
        }),
    });
  }

  return groups;
};

const scoreError = (message, field, criterion) => {
  const err = new Error(message);
  err.status = 400;
  err.code = "SCORE_INVALID";
  err.field = field;
  err.criterion = criterion;
  return err;
};

const validateScore = (value, max, field, criterion) => {
  const n = Number(value);
  if (!Number.isFinite(n)) {
    throw scoreError(`درجة «${criterion}» ليست رقمًا صالحًا`, field, criterion);
  }
  if (n < 0) {
    throw scoreError(`درجة «${criterion}» لا يمكن أن تكون أقل من صفر`, field, criterion);
  }
  if (max !== null && max !== undefined && n > max) {
    throw scoreError(
      `درجة «${criterion}» (${n}) تتجاوز الحد الأقصى المسموح (${max})`,
      field,
      criterion,
    );
  }
  return round2(n);
};

const getPath = (obj, pathName) =>
  String(pathName)
    .split(".")
    .reduce((acc, part) => (acc && typeof acc === "object" ? acc[part] : undefined), obj);

const setPath = (obj, pathName, value) => {
  const parts = String(pathName).split(".");
  let cursor = obj;
  for (let i = 0; i < parts.length - 1; i += 1) {
    if (!cursor[parts[i]] || typeof cursor[parts[i]] !== "object") cursor[parts[i]] = {};
    cursor = cursor[parts[i]];
  }
  cursor[parts[parts.length - 1]] = value;
};

const sumResearchRows = (rows) =>
  round2(
    (Array.isArray(rows) ? rows : []).reduce(
      (sum, row) =>
        sum + (Number(row && row.researchScore) || 0) + (Number(row && row.researcherRoleScore) || 0),
      0,
    ),
  );

// يطبّق مجموعة الدرجات الكاملة المرسلة على الكائن الحالي، يعيد حساب كل الإجماليات،
// ويرجع التغييرات الفعلية (حقلًا بحقل) لكتابة سجل التدقيق. لا يُوثق بأي إجمالي مرسل.
const validateAndRecompute = (
  currentEvaluation = {},
  payloadEvaluation = {},
  entry,
  application = null,
) => {
  if (!entry || !entry.Evaluation) throw new Error("exception evaluation entry is required");
  const scoring = entry.scoring;
  const { leaves, rows } = buildMaxMap(entry.Evaluation);
  const current =
    currentEvaluation && typeof currentEvaluation === "object" ? currentEvaluation : {};
  const payload =
    payloadEvaluation && typeof payloadEvaluation === "object" ? payloadEvaluation : {};
  const next = JSON.parse(JSON.stringify(current));
  const changes = [];

  const recordChange = (field, before, after) => {
    if (before === after) return;
    changes.push({ field, before: before === undefined ? null : before, after });
  };

  const recomputeScalars = new Set();
  const generalResearch = isGeneralResearchEntry(entry, leaves);
  const recomputeGeneralLeaves = false;
  // لا تُعاد حساب بنود القسم المجمّعة إلا إذا تغيّرت درجة صف فعلًا؛ إرسال
  // الصفوف كما هي (أو تعديل ملاحظة فقط) لا يمسّ البنود المخزّنة.
  let generalGradesChanged = false;

  // 1) البنود الرقمية داخل المجموعات والقيم المفردة.
  for (const pathName of Object.keys(leaves)) {
    if (pathName === "finalScore" || pathName.endsWith(".total")) continue;
    if (recomputeScalars.has(pathName)) continue;
    if (
      recomputeGeneralLeaves &&
      (pathName === GENERAL_RESEARCH_MAP.researchScore ||
        pathName === GENERAL_RESEARCH_MAP.researcherRoleScore)
    ) {
      continue;
    }
    const sent = getPath(payload, pathName);
    if (sent === undefined || sent === null || sent === "") continue;
    const criterion = labelFor(scoring, pathName);
    const n = validateScore(sent, leaves[pathName], pathName, criterion);
    const before = getPath(next, pathName);
    setPath(next, pathName, n);
    recordChange(`evaluation.${pathName}`, before ?? null, n);
  }

  // 2) صفوف الأبحاث (درجة البحث + درجة الدور + ملاحظة الصف).
  for (const arrayKey of RESEARCH_ARRAY_KEYS) {
    if (!Array.isArray(payload[arrayKey])) continue;
    if (!Array.isArray(next[arrayKey])) next[arrayKey] = [];
    const existingById = new Map(
      next[arrayKey].map((row) => [String((row && row.researchId) || ""), row]),
    );
    const rowMaxes = rows[arrayKey] || {};
    // القطاع العام بلا صفوف مخزّنة بعد (التحكيم الأصلي مجمّع): تُنشأ الصفوف
    // المرسلة من صفحة التعديل كصفوف جديدة عند غياب أي صفوف مخزّنة.
    const hadStoredRows = Array.isArray(current[arrayKey]) && current[arrayKey].length > 0;
    for (const sentRow of payload[arrayKey]) {
      if (!sentRow || typeof sentRow !== "object") continue;
      const researchId = String(sentRow.researchId || "");
      let existing = existingById.get(researchId);
      if (!existing && generalResearch && arrayKey === "researchScores" && !hadStoredRows && researchId) {
        existing = { researchId, researchScore: null, researcherRoleScore: null, note: "" };
        next[arrayKey].push(existing);
        existingById.set(researchId, existing);
      }
      if (!existing) {
        throw scoreError(
          `صف بحث غير موجود في هذا التحكيم: ${researchId}`,
          `evaluation.${arrayKey}.${researchId}`,
          `صف بحث ${researchId}`,
        );
      }
      for (const leaf of RESEARCH_ROW_LEAVES) {
        if (sentRow[leaf] === undefined || sentRow[leaf] === null || sentRow[leaf] === "") continue;
        const criterion = `${labelFor(scoring, leaf)} — بحث ${researchId}`;
        const n = validateScore(
          sentRow[leaf],
          rowMaxes[leaf] ?? null,
          `evaluation.${arrayKey}.${researchId}.${leaf}`,
          criterion,
        );
        const before = existing[leaf] ?? null;
        existing[leaf] = n;
        recordChange(`evaluation.${arrayKey}.${researchId}.${leaf}`, before, n);
        if (arrayKey === "researchScores" && before !== n) generalGradesChanged = true;
      }
      if (typeof sentRow.note === "string") {
        const note = sentRow.note.trim().slice(0, 2000);
        const before = existing.note || "";
        if (before !== note) {
          existing.note = note;
          recordChange(`evaluation.${arrayKey}.${researchId}.note`, before || null, note || null);
        }
      }
    }
  }

  // 2ب) ملاحظات الاستمارة (evaluation.notes): خريطة مسار ← نص. تُقبل مفاتيح
  // مسارات المعايير الموجودة في leaves ومفاتيح الأقسام ومفاتيح صفوف الأبحاث
  // فقط؛ القيم نص بعد trim بطول أقصى 500 والفارغ يُحذف. لا تؤثر في أي إجمالي.
  if (payload.notes && typeof payload.notes === "object" && !Array.isArray(payload.notes)) {
    if (!next.notes || typeof next.notes !== "object" || Array.isArray(next.notes)) {
      next.notes = {};
    }
    const sectionKeys = new Set([...SCALAR_KEYS, ...RESEARCH_ARRAY_KEYS]);
    for (const pathName of Object.keys(leaves)) {
      sectionKeys.add(pathName.includes(".") ? pathName.split(".")[0] : pathName);
    }
    const researchRowKeys = new Set();
    for (const arrayKey of RESEARCH_ARRAY_KEYS) {
      for (const row of Array.isArray(next[arrayKey]) ? next[arrayKey] : []) {
        const researchId = String((row && row.researchId) || "");
        if (!researchId) continue;
        researchRowKeys.add(`${arrayKey}.${researchId}`);
        researchRowKeys.add(`${arrayKey}.${researchId}.note`);
      }
    }
    for (const [key, rawValue] of Object.entries(payload.notes)) {
      if (typeof rawValue !== "string") continue;
      const text = rawValue.trim().slice(0, 500);
      const isLeaf =
        leaves[key] !== undefined && key !== "finalScore" && !key.endsWith(".total");
      if (!isLeaf && !sectionKeys.has(key) && !researchRowKeys.has(key)) continue;
      const beforeRaw = next.notes[key];
      const before = typeof beforeRaw === "string" && beforeRaw ? beforeRaw : null;
      if (!text) {
        if (before !== null) {
          delete next.notes[key];
          recordChange(`evaluation.notes.${key}`, before, null);
        }
        continue;
      }
      if (text !== before) {
        next.notes[key] = text;
        recordChange(`evaluation.notes.${key}`, before, text);
      }
    }
  }

  // لا تُحسب أي درجات أو إجماليات تلقائيًا (بلا اشتقاق وبلا درجة نهائية).

  return { next, changes, maxMap: { leaves, rows } };
};

module.exports = {
  getRegistry,
  buildMaxMap,
  buildGroups,
  validateAndRecompute,
  validateScore,
  labelFor,
  researchSubtotals,
  GROUP_LABELS,
  LEAF_LABELS,
  RESEARCH_ARRAY_KEYS,
  RESEARCH_ROW_LEAVES,
  SCALAR_KEYS,
  GENERAL_RESEARCH_ENTRIES,
  GENERAL_RESEARCH_MAP,
};
