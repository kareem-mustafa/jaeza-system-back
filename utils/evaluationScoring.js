"use strict";

/**
 * احتساب الدرجات لكل حقل — منطق واحد للجوائز الست.
 *
 * القاعدة التي قررها صاحب النظام:
 * - درجة واحدة لكل بند كما تُسعّره الاستمارة: «الجوائز والمنح وبراءات الاختراع»
 *   بند واحد بدرجة واحدة، وما تحته (كل جائزة، كل براءة) تفصيل وإثبات لا درجات.
 *   الاستثناء الذي تصنعه الاستمارة نفسها: كل بحث له درجته (ودرجة دوره)، لأن
 *   الاستمارة تسعّر صف البحث وتحُدّ عدده. الدرجات تُحفظ على البند (fieldScores).
 * - الخادم لا يشتق أي درجة من بيانات أخرى (لا H-index ولا أعداد ولا أنواع).
 *   وظيفته الوحيدة: ألا يتجاوز كل حقل حده، وألا يتجاوز كل بند حده، ثم يجمع.
 * - إجمالي البند = مجموع درجات حقوله (بحد أقصى البند)، إجمالي القسم = مجموع
 *   بنوده (بحد أقصى القسم)، الدرجة النهائية = مجموع الأقسام (بحد أقصى 100).
 * - أي إجمالي يرسله العميل يُتجاهل ويُعاد حسابه من الحقول.
 */

/**
 * متوسط كل قسم كما يعرضه دليل الدرجات: مجموع متوسطات بنود القسم.
 *
 * المدخل: scoreAverages كما بناها الملخّص (مفاتيح متداخلة: مجموعة.بند).
 * المخرج: { [sectionKey]: رقم مدوّر لخانة عشرية واحدة } — بنفس مفاتيح
 * أقسام دليل الدرجات في الواجهة (award-scoring.config)، لأن الواجهة تقرأ
 * sectionAverageByKey[section.key]. الأقسام بلا أي بند مسجّل تُحذف،
 * وبلا تقييمات يعود {} كما يعود scoreAverages.
 *
 * إجمالي القسم المحفوظ في `<القسم>.total` ليس بندًا: مجموع البنود يساويه
 * أصلًا، فاحتسابه معها يضاعف متوسط القسم. لذلك يُستثنى مفتاح `total` من
 * الجمع، ويبقى متوسط القسم = مجموع متوسطات بنوده فقط.
 */
const SECTION_TOTAL_LEAF = 'total';

const sectionAveragesFrom = (scoreAverages, sectionGroups) => {
  const out = {};
  if (!scoreAverages || typeof scoreAverages !== 'object') return out;
  const leafSum = (value) => {
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      return Object.entries(value).reduce(
        (sum, [key, entry]) =>
          key === SECTION_TOTAL_LEAF ? sum : sum + leafSum(entry),
        0,
      );
    }
    return 0;
  };
  const hasLeaf = (value) => {
    if (typeof value === 'number' && Number.isFinite(value)) return true;
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      return Object.entries(value).some(
        ([key, entry]) => key !== SECTION_TOTAL_LEAF && hasLeaf(entry),
      );
    }
    return false;
  };
  Object.keys(sectionGroups || {}).forEach((sectionKey) => {
    const groups = sectionGroups[sectionKey] || [];
    const present = groups.filter((group) => hasLeaf(scoreAverages[group]));
    if (present.length === 0) return;
    const sum = present.reduce((acc, group) => acc + leafSum(scoreAverages[group]), 0);
    out[sectionKey] = Math.round(sum * 10) / 10;
  });
  return out;
};

const round2 = (value) => Math.round((Number(value) || 0) * 100) / 100;

const toNumber = (value) => {
  if (value === null || value === undefined || String(value).trim() === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};

// لا قصّ: الدرجة تُحفظ كما دخلت. تجاوز الحد يُرفض في الـvalidator قبل الوصول.
const storeScore = (value) => {
  const number = toNumber(value);
  if (number === null || number < 0) return 0;
  return number;
};

const getPath = (source, path) => {
  if (!source || !path) return undefined;
  return path.split(".").reduce((node, key) => (node == null ? undefined : node[key]), source);
};

const setPath = (target, path, value) => {
  if (!target || !path) return target;
  const parts = path.split(".");
  let node = target;
  for (let index = 0; index < parts.length - 1; index += 1) {
    if (!node[parts[index]] || typeof node[parts[index]] !== "object") node[parts[index]] = {};
    node = node[parts[index]];
  }
  node[parts[parts.length - 1]] = value;
  return target;
};

const isResearchLike = (item) =>
  item?.per === "research" || item?.per === "council" || item?.per === "international";

const fieldsOf = (item) =>
  Array.isArray(item?.fields) && item.fields.length
    ? item.fields
    : [{ key: "score", label: "الدرجة", max: item?.max }];

const makeRow = (item, field, score, { entryId = "", note = "" } = {}) => ({
  section: item.section,
  item: item.key,
  path: item.path,
  fieldKey: field.key,
  label: field.label || item.label,
  max: field.max,
  score: round2(storeScore(score)),
  // البند الموحّد لا يحمل معرّف مدخل: درجته واحدة، ومدخلاته تفصيل.
  ...(isResearchLike(item) && entryId ? { entryId: String(entryId) } : {}),
  ...(note ? { note: String(note).slice(0, 2000) } : {}),
});

/**
 * يقرأ الحقول من الطلب: fieldScores إن وُجدت، وإلا القيم القديمة (درجة لكل بند)
 * وصفوف الأبحاث القديمة — كي لا تنكسر البيانات أو الشاشات القديمة.
 */
const readFieldScores = (input, award) => {
  const rows = [];
  const seen = new Set();
  // بند موحّد = درجة واحدة مهما تكررت صفوفه؛ بند بحثي = صف لكل بحث.
  const push = (row, uniqueKey) => {
    const research = isResearchLike(award.item(row.item));
    const key =
      uniqueKey ||
      (research
        ? `${row.item}|${row.fieldKey}|${row.entryId || ""}`
        : `${row.item}|${row.fieldKey}`);
    if (seen.has(key)) return;
    seen.add(key);
    rows.push(row);
  };

  if (Array.isArray(input?.fieldScores)) {
    for (const [index, raw] of input.fieldScores.entries()) {
      if (!raw || typeof raw !== "object") continue;
      const item = award.item(raw.item);
      if (!item) continue;
      const fields = fieldsOf(item);
      const field =
        fields.find((entry) => entry.key === raw.fieldKey) ||
        (raw.fieldKey === undefined || raw.fieldKey === "score" ? fields[0] : null);
      if (!field) continue;
      const score = toNumber(raw.score);
      if (score === null) continue;
      const row = makeRow(item, field, score, { entryId: raw.entryId, note: raw.note });
      push(
        row,
        isResearchLike(item) && !row.entryId
          ? `${item.key}|${field.key}|#${raw.index ?? index}`
          : undefined,
      );
    }
    return rows;
  }

  for (const item of award.allItems()) {
    if (isResearchLike(item)) continue;
    const value = toNumber(getPath(input, item.path));
    if (value === null) continue;
    push(makeRow(item, fieldsOf(item)[0], value));
  }

  // صفوف الأبحاث القديمة: صفوف المجلس تُغذّي بند المجلس، وصفوف الأبحاث الدولية
  // تُغذّي بند الدولية، والاستمارة ذات البند الواحد (التقديرية/إنساني) تأخذ
  // الاثنين معًا.
  const feedRows = (list, allow) => {
    for (const [index, raw] of (Array.isArray(list) ? list : []).entries()) {
      if (!raw || typeof raw !== "object") continue;
      const entryId = String(raw.researchId || raw._id || "").trim();
      for (const item of award.allItems()) {
        if (!isResearchLike(item) || !allow(item)) continue;
        for (const field of fieldsOf(item)) {
          const value = toNumber(raw[field.key]);
          if (value === null) continue;
          push(
            makeRow(item, field, value, { entryId, note: raw.note }),
            `${item.key}|${field.key}|${entryId || `#${index}`}`,
          );
        }
      }
    }
  };

  feedRows(input?.councilApproved, (item) => item.per === "council" || item.per === "research");
  feedRows(input?.researchScores, (item) => item.per === "international" || item.per === "research");

  // استمارات القطاع الإنساني ترسل درجة قسم النشر كرقم واحد (بلا صفوف أبحاث).
  for (const item of award.allItems()) {
    if (!isResearchLike(item)) continue;
    if (rows.some((row) => row.item === item.key)) continue;
    const value = toNumber(getPath(input, item.path));
    if (value === null) continue;
    // درجة مجمّعة للبند كله (بلا صفوف) — سقفها سقف البند لا سقف البحث الواحد.
    const field = { ...fieldsOf(item)[0], max: item.max };
    push(makeRow(item, field, value));
  }

  return rows;
};

/**
 * يجمع الحقول إلى بنود ثم أقسام ثم درجة نهائية، ويكتب الناتج في مستند التقييم.
 * لا يقرأ أي إجمالي مرسل من العميل.
 */
const applyFieldScores = (evaluation, input, award) => {
  const target = evaluation && typeof evaluation === "object" ? evaluation : {};
  const rows = readFieldScores(input || {}, award);

  // الصفوف الجديدة (fieldScores) تُجمَّع هنا. الطلب القديم (درجة لكل بند) يمر
  // كما حسَبته قواعد الجائزة نفسها في التطبيع، فلا نعيد حسابه بقاعدة أخرى.
  const hasFields = Array.isArray(input?.fieldScores);
  const itemTotals = {};
  for (const item of award.allItems()) {
    if (hasFields) {
      const own = rows.filter((row) => row.item === item.key);
      const sum = round2(own.reduce((total, row) => total + row.score, 0));
      itemTotals[item.key] = sum;
      setPath(target, item.path, itemTotals[item.key]);
      continue;
    }
    // بنود البحث المنفصلة (العلوم) تُجمع من صفوف الأبحاث المرسلة؛ بنود
    // الاستمارات الإنسانية (مجلس/دولي) تحسبها قواعد الجائزة نفسها في التطبيع.
    const own = rows.filter((row) => row.item === item.key);
    const researchItems = award.allItems().filter(isResearchLike);
    const separateResearchItems = researchItems.length > 1;
    // بند بحثي: الدرجة = مجموع درجات الأبحاث المرسلة، مع حدّ عدد الأبحاث الذي
    // تنص عليه الاستمارة (نأخذ الأعلى درجة أولًا). بند الدور في العلوم بلا حدّ
    // عدد مستقل: يُجمع كما هو ثم يقصّه سقف البند.
    if (isResearchLike(item) && own.length) {
      // البحث الواحد = صف درجة البحث + صف درجة الدور لنفس المعرّف.
      const byEntry = new Map();
      own.forEach((row, index) => {
        const key = row.entryId || `#${index}`;
        byEntry.set(key, round2((byEntry.get(key) || 0) + row.score));
      });
      const cap = Number.isFinite(item.maxPapers) ? item.maxPapers : byEntry.size;
      const counted = [...byEntry.values()].sort((a, b) => b - a).slice(0, cap);
      const sum = round2(counted.reduce((total, value) => total + value, 0));
      itemTotals[item.key] = sum;
      setPath(target, item.path, itemTotals[item.key]);
      continue;
    }
    const value = toNumber(getPath(target, item.path));
    itemTotals[item.key] = round2(value === null ? 0 : value);
  }

  const sectionTotals = {};
  for (const section of award.sections) {
    const sum = round2(section.items.reduce((total, item) => total + itemTotals[item.key], 0));
    sectionTotals[section.key] = sum;
    if (section.totalPath) setPath(target, section.totalPath, sectionTotals[section.key]);
  }

  target.sectionTotals = sectionTotals;
  target.finalScore = round2(
    Object.values(sectionTotals).reduce((total, value) => total + value, 0),
  );

  // صفوف الأبحاث تبقى كما يعرفها باقي الكود (الـPDF والتعديلات الاستثنائية).
  // لو جاءت الصفوف القديمة (researchScores) فالتطبيع السابق وزّعها بالفعل بين
  // councilApproved وresearchScores، ولا نعيد بناءها هنا كي لا نفقد التوزيع.
  const researchItems = award.allItems().filter(isResearchLike);
  if (researchItems.length && !Array.isArray(input?.researchScores)) {
    const byResearch = new Map();
    for (const row of rows) {
      if (!researchItems.some((item) => item.key === row.item)) continue;
      const entryId = row.entryId || "";
      if (!entryId) continue;
      const current = byResearch.get(entryId) || { researchId: entryId };
      if (row.fieldKey === "researcherRoleScore") current.researcherRoleScore = row.score;
      else current.researchScore = row.score;
      if (row.note) current.note = row.note;
      byResearch.set(entryId, current);
    }
    if (byResearch.size) target.researchScores = [...byResearch.values()];
  }

  target.fieldScores = rows;
  return target;
};

/**
 * صفوف عرض البحث كما يرسلها المحكّم: الدور، الربع/درجة المجلس، التخصص،
 * درجة الصف، والملاحظة. تُحفظ كما هي كي تعود إلى الشاشة عند إعادة فتح
 * التقييم، ولا تدخل في أي درجة — الدرجات تُجمع من councilApproved /
 * researchScores أو من fieldScores وحدها.
 */
const readResearchDisplayRows = (rows, maxScore) => {
  const out = [];
  const seen = new Set();
  for (const raw of Array.isArray(rows) ? rows : []) {
    if (!raw || typeof raw !== "object") continue;
    const researchId = String(raw.researchId || "").trim();
    if (!/^[0-9a-fA-F]{24}$/.test(researchId) || seen.has(researchId)) continue;
    seen.add(researchId);
    const row = { researchId };
    for (const key of ["role", "quartile", "councilRating"]) {
      const text = typeof raw[key] === "string" ? raw[key].trim().slice(0, 100) : "";
      if (text) row[key] = text;
    }
    if (typeof raw.isSpecialized === "boolean") row.isSpecialized = raw.isSpecialized;
    const score = toNumber(raw.score);
    if (score !== null && score >= 0) {
      row.score = round2(
        Number.isFinite(maxScore) ? Math.min(score, maxScore) : score,
      );
    }
    const note = typeof raw.note === "string" ? raw.note.trim().slice(0, 2000) : "";
    if (note) row.note = note;
    out.push(row);
  }
  return out;
};

/** بيانات العرض المحفوظة مع صف درجات: تُقرأ من نفس الصف إن وُجدت. */
const readRowDisplayMeta = (raw) => {
  const meta = {};
  for (const key of ["role", "quartile", "councilRating"]) {
    const text = typeof raw?.[key] === "string" ? raw[key].trim().slice(0, 100) : "";
    if (text) meta[key] = text;
  }
  if (typeof raw?.isSpecialized === "boolean") meta.isSpecialized = raw.isSpecialized;
  const score = toNumber(raw?.score);
  if (score !== null && score >= 0) meta.score = round2(score);
  return meta;
};

/** مجموع حقل واحد من الحقول المحفوظة (للعرض وإعادة التحميل). */
const fieldScoreOf = (evaluation, itemKey, fieldKey = "score", entryId = "") => {
  const rows = Array.isArray(evaluation?.fieldScores) ? evaluation.fieldScores : [];
  const row = rows.find(
    (entry) =>
      entry.item === itemKey &&
      (entry.fieldKey || "score") === fieldKey &&
      String(entry.entryId || "") === String(entryId || ""),
  );
  return row ? row.score : null;
};

module.exports = {
  round2,
  sectionAveragesFrom,
  storeScore,
  getPath,
  setPath,
  fieldsOf,
  isResearchLike,
  readFieldScores,
  applyFieldScores,
  fieldScoreOf,
  readResearchDisplayRows,
  readRowDisplayMeta,
};
