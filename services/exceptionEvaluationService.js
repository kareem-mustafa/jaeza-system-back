// خدمات مشترك: REGISTRY، buildGroups، validateAndRecompute — تعديل استثنائي على درجات التحكيم.
// السقوف تُقرأ من مخططات Mongoose نفسها (validators من نوع max) حتى لا تنفصل عن مخططات التحكيم الحالية،
// والإجماليات تُعاد حسابها هنا دائمًا ولا يُوثق بأي إجمالي مرسل من العميل.

const GROUP_LABELS = {
  scipScore: "النشر العلمي الدولي",
  internationalResearchEvaluationScore: "تقييم الأبحاث الدولية",
  scientificActivity: "النشاط العلمي والمجتمعي",
  communityActivity: "النشاط المجتمعي والإداري",
  communityActivities: "النشاط المجتمعي والإداري",
  councilApprovedResearchScore: "النشر العلمي الدولي (أبحاث المجلس والأبحاث الدولية)",
  internationalResearchScore: "الأبحاث الدولية",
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

// مجموعات قابلة للعرض/التحرير من كائن تحكيم مخزّن: مجموعات كائنات بإجمالي،
// قيم مفردة، وصفوف أبحاث.
const buildGroups = (evaluation = {}, entry) => {
  const ev = evaluation && typeof evaluation === "object" ? evaluation : {};
  const { leaves, rows } = buildMaxMap(entry.Evaluation);
  const scoring = entry.scoring;
  const groups = [];

  const groupKeys = [];
  for (const pathName of Object.keys(leaves)) {
    const groupKey = pathName.includes(".") ? pathName.split(".")[0] : pathName;
    if (groupKey !== "finalScore" && !groupKeys.includes(groupKey)) groupKeys.push(groupKey);
  }

  for (const groupKey of groupKeys) {
    if (SCALAR_KEYS.includes(groupKey)) {
      groups.push({
        key: groupKey,
        kind: "scalar",
        label: (scoring && scoring.scoreInfo && scoring.scoreInfo[groupKey] &&
          scoring.scoreInfo[groupKey].label) || GROUP_LABELS[groupKey] || groupKey,
        hint: hintFor(scoring, groupKey),
        value: ev[groupKey] ?? null,
        max: leaves[groupKey] ?? null,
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
    if (total === null || total === undefined) {
      total = round2(items.reduce((sum, item) => sum + (Number(item.value) || 0), 0));
    }
    groups.push({
      key: groupKey,
      kind: "object",
      label: GROUP_LABELS[groupKey] || groupKey,
      total,
      totalMax: leaves[`${groupKey}.total`] ?? null,
      items,
    });
  }

  for (const arrayKey of RESEARCH_ARRAY_KEYS) {
    if (!Array.isArray(ev[arrayKey])) continue;
    const rowMaxes = rows[arrayKey] || {};
    groups.push({
      key: arrayKey,
      kind: "researchRows",
      label: GROUP_LABELS[arrayKey] || arrayKey,
      rowMaxes,
      rows: ev[arrayKey].map((row) => {
        const researchScore = row && row.researchScore != null ? row.researchScore : null;
        const researcherRoleScore =
          row && row.researcherRoleScore != null ? row.researcherRoleScore : null;
        return {
          researchId: String((row && row.researchId) || ""),
          researchScore,
          researcherRoleScore,
          note: (row && row.note) || "",
          rowTotal: round2((Number(researchScore) || 0) + (Number(researcherRoleScore) || 0)),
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
const validateAndRecompute = (currentEvaluation = {}, payloadEvaluation = {}, entry) => {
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

  // القيم المفردة التي ستُعاد حسابها من صفوف الأبحاث لا تُقرأ من الحمولة مباشرة.
  const recomputeScalars = new Set();
  const payloadHasRows =
    RESEARCH_ARRAY_KEYS.some((key) => Array.isArray(payload[key]));
  if (payloadHasRows) {
    if (SCALAR_KEYS.includes("internationalResearchScore") && leaves.internationalResearchScore !== undefined) {
      recomputeScalars.add("councilApprovedResearchScore");
      recomputeScalars.add("internationalResearchScore");
    } else if (leaves.councilApprovedResearchScore !== undefined) {
      recomputeScalars.add("councilApprovedResearchScore");
    }
  }

  // 1) البنود الرقمية داخل المجموعات والقيم المفردة.
  for (const pathName of Object.keys(leaves)) {
    if (pathName === "finalScore" || pathName.endsWith(".total")) continue;
    if (recomputeScalars.has(pathName)) continue;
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
    for (const sentRow of payload[arrayKey]) {
      if (!sentRow || typeof sentRow !== "object") continue;
      const researchId = String(sentRow.researchId || "");
      const existing = existingById.get(researchId);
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

  // 3) إعادة حساب القيم المفردة المنشورة من صفوفها عند إرسال الصفوف.
  if (recomputeScalars.has("councilApprovedResearchScore")) {
    const fromCouncil = sumResearchRows(next.councilApproved);
    const fromResearch = sumResearchRows(next.researchScores);
    const cap = leaves.councilApprovedResearchScore;
    const councilValue = round2(
      Math.min(
        recomputeScalars.has("internationalResearchScore") ? fromCouncil : fromCouncil + fromResearch,
        cap ?? Number.POSITIVE_INFINITY,
      ),
    );
    const before = next.councilApprovedResearchScore ?? null;
    next.councilApprovedResearchScore = councilValue;
    recordChange("evaluation.councilApprovedResearchScore", before, councilValue);
  }
  if (recomputeScalars.has("internationalResearchScore")) {
    const cap = leaves.internationalResearchScore;
    const value = round2(Math.min(sumResearchRows(next.researchScores), cap ?? Number.POSITIVE_INFINITY));
    const before = next.internationalResearchScore ?? null;
    next.internationalResearchScore = value;
    recordChange("evaluation.internationalResearchScore", before, value);
  }

  // 4) إجماليات المجموعات ثم الدرجة النهائية — من البنود حصرًا.
  let grandTotal = 0;
  const groupKeys = new Set();
  for (const pathName of Object.keys(leaves)) {
    if (!pathName.includes(".")) continue;
    const groupKey = pathName.split(".")[0];
    if (groupKey === "finalScore") continue;
    groupKeys.add(groupKey);
  }
  for (const groupKey of groupKeys) {
    const group = next[groupKey];
    if (!group || typeof group !== "object") continue;
    let sum = 0;
    for (const pathName of Object.keys(leaves)) {
      if (!pathName.startsWith(`${groupKey}.`) || pathName.endsWith(".total")) continue;
      sum += Number(getPath(next, pathName)) || 0;
    }
    const cap = leaves[`${groupKey}.total`];
    const total = round2(cap !== null && cap !== undefined ? Math.min(sum, cap) : sum);
    group.total = total;
    grandTotal += total;
  }
  for (const scalarKey of SCALAR_KEYS) {
    if (leaves[scalarKey] !== undefined) grandTotal += Number(next[scalarKey]) || 0;
  }
  const finalCap = leaves.finalScore;
  next.finalScore = round2(
    finalCap !== null && finalCap !== undefined
      ? Math.min(grandTotal, finalCap)
      : grandTotal,
  );

  return { next, changes, maxMap: { leaves, rows } };
};

module.exports = {
  getRegistry,
  buildMaxMap,
  buildGroups,
  validateAndRecompute,
  validateScore,
  labelFor,
  GROUP_LABELS,
  LEAF_LABELS,
  RESEARCH_ARRAY_KEYS,
  RESEARCH_ROW_LEAVES,
  SCALAR_KEYS,
};
