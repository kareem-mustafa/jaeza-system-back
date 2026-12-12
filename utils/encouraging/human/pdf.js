// أدوات الجائزة التشجيعية للقطاع الإنساني: generateEncouragingHumanReportPDF، createEvaluationPdfBuffer، buildEvaluationHtml، buildReportHtml، buildEncouragingHumanRows، saveEvaluationPdf، PRIZES، OUTPUT_DIRS، modelName، loadFontCss، REMOTE_FONT_LINKS، getBrowser، closeBrowser، renderPdf، renderPdfCached، withSlot، PAGE_W، PAGE_H.
"use strict";





const fs = require("fs");
const path = require("path");
const mongoose = require("mongoose");
const { GLOBAL_ERRORS } = require("../../../config/formRules");
const Report = require("../../../models/global/Report");
const { safeUnlink } = require("../../files");
const { STATUS } = require("./status");
const { applicantPopulate, judgePopulate } = require("./references");
const PROJECT_ROOT = path.join(__dirname, "../../../");
const EMPTY = "—";




const REPORT_LAYOUT_EPOCH = Date.parse("2026-12-06T00:00:00Z") || 0;

const PRIZES = {
  "جائزة الجامعة التشجيعية": { key: "Encouraging", short: "التشجيعية" },
};

const SECTOR = "Human";
const OUTPUT_DIR = "generated-files/encouraging/human";

const JUDGE_SIGNATURE_TITLE = "توقيع المحكّم";
const HEAD_SIGNATURE_TITLE = "توقيع رئيس اللجنة";
const CATEGORY_TITLE = "العلوم الإنسانية والتربوية والتجارية";
const PRIZE_KEY = "Encouraging";


const UNIVERSITY_NAME = "جامعة قنا";
const DEPARTMENT_NAME = "إدارة الدراسات العليا والبحوث";


const LOGO_CANDIDATES = [
  path.join(PROJECT_ROOT, "utils/assets/logo.png"),
  path.join(__dirname, "assets/logo.png"),
];

const REPLACED_STATUS = "مستبدل";
const SUPERVISOR_ROLES = ["supervisor", "admin"];

const modelName = (kind) => `Encouraging${kind}HumanSector`;
const tryModel = (name) => mongoose.models[name] || null;


;



const orDash = (lines) => {
  const clean = lines.filter(Boolean);
  return clean.length ? clean : [EMPTY];
};


const itemNoteOf = (evaluation, dottedPath) => {
  const notes = evaluation?.notes;
  if (!notes || typeof notes !== "object" || Array.isArray(notes)) return "";
  const leaf = String(dottedPath.split(".").pop());
  return String(notes[dottedPath] ?? notes[leaf] ?? "").trim();
};


const mergeJudgesNotes = (evaluations) => {
  const merged = {};
  for (const ev of evaluations) {
    const notes = ev?.notes;
    if (!notes || typeof notes !== "object" || Array.isArray(notes)) continue;
    for (const [key, raw] of Object.entries(notes)) {
      const text = typeof raw === "string" ? raw.trim() : "";
      if (!text) continue;
      (merged[key] ||= []);
      if (!merged[key].includes(text)) merged[key].push(text);
    }
  }
  return Object.fromEntries(Object.entries(merged).map(([k, list]) => [k, list.join(" / ")]));
};

const noteLinesOf = (evaluation, dottedPath) => {
  const map = evaluation?.noteLines;
  if (map && typeof map === "object" && !Array.isArray(map)) {
    const leaf = String(dottedPath.split(".").pop());
    const lines = map[dottedPath] ?? map[leaf];
    if (Array.isArray(lines) && lines.length) return lines;
  }
  const single = itemNoteOf(evaluation, dottedPath);
  return single ? [single] : [];
};

const mergeJudgesNoteLines = (evaluations) => {
  const merged = {};
  for (const ev of evaluations) {
    const notes = ev?.notes;
    if (!notes || typeof notes !== "object" || Array.isArray(notes)) continue;
    for (const [key, raw] of Object.entries(notes)) {
      const text = typeof raw === "string" ? raw.trim() : "";
      if (!text) continue;
      (merged[key] ||= []);
      if (!merged[key].includes(text)) merged[key].push(text);
    }
  }
  return merged;
};

const httpError = (status, code) =>
  Object.assign(new Error(GLOBAL_ERRORS[code]?.message || code), { status, code });

const round2 = (n) => Math.round(n * 100) / 100;
const sid = (value) => String(value?._id ?? value?.id ?? value ?? "");
const personName = (person) => person?.fullName || person?.name || "";

const titleOf = (ref) =>
  !ref ? "" : typeof ref === "string" ? "" : ref.title || ref.name || "";

const fileExists = (filePath) =>
  fs.promises.access(filePath).then(
    () => true,
    () => false,
  );


let logoCache;
const loadLogoDataUri = async () => {
  if (logoCache !== undefined) return logoCache;
  for (const file of LOGO_CANDIDATES) {
    try {
      const buf = await fs.promises.readFile(file);
      const ext = path.extname(file).slice(1).toLowerCase();
      const mime = ext === "jpg" ? "jpeg" : ext === "svg" ? "svg+xml" : ext;
      logoCache = `data:image/${mime};base64,${buf.toString("base64")}`;
      return logoCache;
    } catch {
      
    }
  }
  logoCache = null;
  return logoCache;
};

const formatArabicDate = (date = new Date()) =>
  date.toLocaleDateString("ar-EG-u-nu-latn", { day: "numeric", month: "long", year: "numeric" });


const escapeHtml = (value) => {
  if (value === null || value === undefined || value === "") return EMPTY;
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
};

const formatNumber = (value) =>
  value === null || value === undefined || Number.isNaN(value)
    ? EMPTY
    : Number(value).toLocaleString("en-US", { maximumFractionDigits: 2 });


const docName = (rawName) => {
  const name = (rawName || "").trim();
  if (!name) return "";
  return /^(أ\.?\s?)?د[\s./]/.test(name) ? name : `د/ ${name}`;
};

const REPORT_STYLES = `
  * { margin: 0; padding: 0; box-sizing: border-box; }
  @page { size: A4 portrait; margin: 28px 34px 34px 34px; }
  body {
    font-family: 'Cairo', 'Tahoma', 'Arial', sans-serif; direction: rtl; color: #1a202c;
    background: #fff; font-size: 11.5px; line-height: 1.55;
    overflow-wrap: anywhere; word-break: break-word;
  }

  /* الترويسة: لوجو + اسم الجامعة، ثم العنوان والسطور تحته في النص */
  .report-header {
    text-align: center; border-bottom: 2px solid #1e293b;
    padding-bottom: 0.8rem; margin-bottom: 1rem;
  }
  .header-logo-row {
    display: flex; flex-direction: row; align-items: center; justify-content: center;
    gap: 0.6rem; margin-bottom: 0.9rem;
  }
  .university-logo { width: 46px; height: 46px; flex: 0 0 auto; }
  .university-logo img { width: 100%; height: 100%; object-fit: contain; }
  .logo-text { display: flex; flex-direction: column; align-items: flex-start; text-align: right; }
  .university-name { font-size: 1.05rem; font-weight: 800; color: #1e293b; line-height: 1.3; }
  .department-name { margin-top: 0.1rem; font-size: 0.78rem; font-weight: 700; color: #475569; }
  .report-title { font-size: 1.2rem; font-weight: 800; color: #0f172a; line-height: 1.5; }
  .report-sub { margin-top: 0.1rem; font-size: 0.85rem; font-weight: 600; color: #374151; }
  .report-date { margin-top: 0.2rem; font-size: 0.8rem; font-weight: 600; color: #475569; }

  .info-table { margin-bottom: 8px; font-size: 12.5px; }
  .info-table td { padding: 9px 10px; vertical-align: middle; line-height: 1.7; }
  .info-table td.lbl {
    width: 17%; font-weight: 700; color: #1f2937; background: #f1f4f9;
    -webkit-print-color-adjust: exact; print-color-adjust: exact;
  }
  .info-table td.val { width: 33%; font-weight: 700; }
  .info-table .ltr { direction: ltr; unicode-bidi: isolate; display: inline-block; }
  .caption { font-size: 10.5px; color: #6b7280; margin: 0 0 6px; }

  table { width: 100%; border-collapse: collapse; table-layout: fixed; }
  th, td { border: 1px solid #333; padding: 5px 7px; vertical-align: top; text-align: right; }
  thead th {
    background: #e5e9f0; text-align: center;
    -webkit-print-color-adjust: exact; print-color-adjust: exact;
  }
  col.c1 { width: 33%; } col.c2 { width: 13%; } col.c3 { width: 13%; } col.c4 { width: 41%; }
  tr { page-break-inside: avoid; break-inside: avoid; }
  td.score {
    text-align: center; white-space: nowrap; font-weight: 700;
    direction: ltr; unicode-bidi: isolate;
  }
  td.notes { font-size: 10.5px; color: #374151; }
  tr.section td, tr.total td { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  tr.section td { background: #f1f4f9; font-weight: 700; }
  tr.total td { background: #1f2937; color: #fff; font-weight: 700; font-size: 13px; }

  .last-block { page-break-inside: avoid; break-inside: avoid; }
  .total-table { margin-top: -1px; }
  .total-table tbody tr:first-child td { border-top: 0; }

  /* جدول بيانات المحكّم (تقرير المحكّم فقط) */
  .judges-info-table { margin-top: 16px; font-size: 12px; }
  .judges-info-table td { text-align: center; vertical-align: middle; }
  .judges-info-table .ltr { direction: ltr; unicode-bidi: isolate; display: inline-block; }

  .sigs {
    display: flex; justify-content: space-around; gap: 20px; margin-top: 38px;
    page-break-inside: avoid; break-inside: avoid;
  }
  .sig { flex: 1 1 0; max-width: 30%; text-align: center; }
  .sig-title { font-weight: 800; font-size: 13px; }
  .sig-line { border-top: 1px solid #111; margin: 44px 12px 6px; }
  .sig-name { font-weight: 700; min-height: 18px; }

  /* صف البحث وصف دوره: فاصل أخف بينهم، وخلية الملاحظات مدموجة */
  tr.research-first td:not(.notes) { border-bottom: 0; }
  tr.section { page-break-after: avoid; break-after: avoid; }
  tr.research-role td { border-top: 1px solid #cbd5e1; }
  tr.research-role td:first-child { padding-right: 20px; }
  td.notes { vertical-align: middle; }
`;

const renderRow = (row) => {
  // خلية الملاحظات ممكن تكون مدموجة على صفين: صف البحث + صف دوره
  const notesCell = row.noNotesCell
    ? ""
    : `<td class="notes"${row.notesRowspan > 1 ? ` rowspan="${row.notesRowspan}"` : ""}>${(row.notes || [])
        .map(escapeHtml)
        .join("<br>")}</td>`;
  const maxCell = row.blankMax ? "" : formatNumber(row.max);
  return `
  <tr class="${row.isSection ? "section" : row.rowClass || ""}">
    <td>${escapeHtml(row.label)}</td>
    <td class="score">${maxCell}</td>
    <td class="score">${formatNumber(row.score)}</td>
    ${notesCell}
  </tr>`;
};

const COLGROUP = `<colgroup><col class="c1" /><col class="c2" /><col class="c3" /><col class="c4" /></colgroup>`;
const HEAD_ROW = `<tr><th>عناصر التحكيم</th><th>الدرجة النهائية</th><th>الدرجة</th><th>ملاحظات</th></tr>`;

const renderTotal = (total) => `<tr class="total">
          <td>الإجمالي</td>
          <td class="score">${formatNumber(total.max)}</td>
          <td class="score">${formatNumber(total.score)}</td>
          <td></td>
        </tr>`;

const renderSignature = ({ name, title }) => `
  <div class="sig">
    <div class="sig-title">${escapeHtml(title)}</div>
    <div class="sig-line"></div>
    <div class="sig-name">${name ? escapeHtml(docName(name)) : ""}</div>
  </div>`;

 
const judgeInfoRow = (judge) => {
  if (!judge) return null;
  const name = personName(judge);
  if (!name) return null;
  return {
    name: docName(name),
    phone: judge.phoneNumber || "",
    nid: judge.NID || "",
    degree: judge.scientificDegree || "",
    college: titleOf(judge.college),
  };
};

const renderJudgesInfoTable = (rows) => {
  if (!rows?.length) return "";
  const head = `<tr><th>اسم المحكم</th><th>رقم التليفون</th><th>الرقم القومي</th><th>الدرجة العلمية</th><th>الكلية</th></tr>`;
  const body = rows
    .map(
      (row) => `<tr>
        <td>${escapeHtml(row.name)}</td>
        <td><span class="ltr">${escapeHtml(row.phone)}</span></td>
        <td><span class="ltr">${escapeHtml(row.nid)}</span></td>
        <td>${escapeHtml(row.degree)}</td>
        <td>${escapeHtml(row.college)}</td>
      </tr>`,
    )
    .join("");
  return `<table class="judges-info-table"><thead>${head}</thead><tbody>${body}</tbody></table>`;
};

const renderLogo = (logo) =>
  logo ? `<div class="university-logo"><img src="${logo}" alt="" /></div>` : "";

const buildReportHtml = (d) => `<!DOCTYPE html>
<html dir="rtl" lang="ar">
<head>
  <meta charset="UTF-8" />
  ${d.fontCss ? `<style>${d.fontCss}</style>` : REMOTE_FONT_LINKS}
  <style>${REPORT_STYLES}</style>
</head>
<body>
  <div class="report-header">
    <div class="header-logo-row">
      ${renderLogo(d.logo)}
      <div class="logo-text">
        <div class="university-name">${escapeHtml(d.universityName)}</div>
        <div class="department-name">${escapeHtml(d.departmentName)}</div>
      </div>
    </div>
    <h2 class="report-title">${escapeHtml(d.reportTitle)}</h2>
    <div class="report-sub">${escapeHtml(d.fieldLine)}</div>
    ${d.cycleLine ? `<div class="report-sub">${escapeHtml(d.cycleLine)}</div>` : ""}
    <div class="report-date">${escapeHtml(d.dateLine)}</div>
  </div>

  <table class="info-table">
    <tbody>
      <tr>
        <td class="lbl">اسم المتقدم:</td>
        <td class="val">${escapeHtml(d.applicantName)}</td>
        <td class="lbl">رقم الطلب:</td>
        <td class="val"><span class="ltr">${escapeHtml(d.referenceCode)}</span></td>
      </tr>
      <tr>
        <td class="lbl">الكلية:</td>
        <td class="val">${escapeHtml(d.college)}</td>
        <td class="lbl">القسم:</td>
        <td class="val">${escapeHtml(d.department)}</td>
      </tr>
      <tr>
        <td class="lbl">الرقم القومي:</td>
        <td class="val" colspan="3"><span class="ltr">${escapeHtml(d.nid)}</span></td>
      </tr>
    </tbody>
  </table>
  ${d.isSupervisor ? `<div class="caption">الدرجات هي متوسط تقييم ${escapeHtml(d.judgesCount)} محكّم</div>` : ""}

  <table>
    ${COLGROUP}
    <thead>${HEAD_ROW}</thead>
    <tbody>${d.rows.slice(0, -2).map(renderRow).join("")}</tbody>
  </table>

  <!-- آخر صفين + الإجمالي + (بيانات المحكّم) + التوقيعات في كتلة واحدة حتى لا يبقى التوقيع وحده في صفحة -->
  <div class="last-block">
    <table class="total-table">
      ${COLGROUP}
      <tbody>
        ${d.rows.slice(-2).map(renderRow).join("")}
        ${renderTotal(d.total)}
      </tbody>
    </table>
    ${d.isSupervisor ? "" : renderJudgesInfoTable(d.judgesInfo)}
    <div class="sigs">${d.signatures.map(renderSignature).join("")}</div>
  </div>
</body>
</html>`;


const deepAverage = (objects) => {
  const list = objects.filter(Boolean);
  if (!list.length) return undefined;

  const result = {};
  for (const key of new Set(list.flatMap((o) => Object.keys(o)))) {
    const values = list.map((o) => o[key]).filter((v) => v !== undefined && v !== null);
    if (!values.length) continue;

    if (values.every((v) => typeof v === "number")) {
      result[key] = round2(values.reduce((sum, v) => sum + v, 0) / values.length);
    } else if (values.every((v) => v && typeof v === "object" && !Array.isArray(v))) {
      result[key] = deepAverage(values);
    } else if (values.every((v) => Array.isArray(v))) {
      
      const groups = new Map();
      for (const list of values) {
        for (const item of list) {
          if (!item || typeof item !== "object") continue;
          const id = String(item.researchId ?? item._id ?? "");
          if (!id) continue;
          if (!groups.has(id)) groups.set(id, []);
          groups.get(id).push(item);
        }
      }
      result[key] = [...groups.values()].map((items) => {
        
        const notes = [
          ...new Set(
            items.map((item) => String(item?.note ?? "").trim()).filter(Boolean),
          ),
        ];
        return {
          ...deepAverage(items),
          researchId: items[0].researchId ?? items[0]._id,
          ...(notes.length ? { note: notes.join(" | ") } : {}),
          ...(notes.length ? { notes } : {}),
        };
      });
    }
  }
  return result;
};


const researchScoreIndex = (evaluation) => {
  const index = new Map();
  [evaluation?.councilApproved, evaluation?.researchScores].forEach((list) => {
    if (!Array.isArray(list)) return;
    list.forEach((item) => {
      const id = String(item?.researchId || "");
      if (id) index.set(id, item);
    });
  });
  return index;
};

const buildSectionAResearchRows = ({ app, evaluation, maxOf }) => {
  const index = researchScoreIndex(evaluation);
  const researchMax = maxOf?.("councilApproved.researchScore") ?? 5;
  const roleMax = maxOf?.("researchScores.researcherRoleScore") ?? 2;
  const council = Array.isArray(app?.councilApprovedResearch) ? app.councilApprovedResearch : [];
  const international = Array.isArray(app?.internationalResearchEvaluation)
    ? app.internationalResearchEvaluation
    : [];
  const out = [];

  const add = (entry, withRole) => {
    const saved = index.get(String(entry?._id)) || {};
    const title = String(entry?.researchTitle || entry?.journalTitle || "").trim();
    if (!title) return;
    const role = withRole ? String(entry?.researcherRole || "").trim() : "";
    const judgeNotes =
      Array.isArray(saved.notes) && saved.notes.length ? saved.notes : [saved.note];
    const noteLines = [...judgeNotes, saved.researcherRoleNote]
      .map((line) => String(line || "").trim())
      .filter(Boolean)
      .filter((line, i, all) => all.indexOf(line) === i);
    out.push({
      label: title,
      score: typeof saved.researchScore === "number" ? saved.researchScore : null,
      max: researchMax,
      notes: noteLines.length ? noteLines : orDash([]),
      notesRowspan: role ? 2 : 1,
      rowClass: role ? "research-first" : "",
    });
    if (role) {
      out.push({
        label: `دور الباحث — ${role}`,
        score: typeof saved.researcherRoleScore === "number" ? saved.researcherRoleScore : null,
        max: roleMax,
        blankMax: true,
        noNotesCell: true,
        rowClass: "research-role",
      });
    }
  };

  council.forEach((entry) => add(entry, false));
  international.forEach((entry) => add(entry, true));
  return out;
};

const buildEncouragingHumanRows = ({ evaluation, app, maxOf }) => {
  const cfg = require("./scoring");
  const ev = evaluation || {};
  const sa = ev.scientificActivity || {};
  const researchEval = ev.internationalResearchEvaluationScore;
  const typeScore =
    typeof researchEval?.researchTypeScore === "number"
      ? researchEval.researchTypeScore
      : null;
  const roleScore =
    typeof researchEval?.researchRoleScore === "number"
      ? researchEval.researchRoleScore
      : null;
  const researchEvalTotal =
    typeof researchEval?.total === "number"
      ? researchEval.total
      : typeScore !== null || roleScore !== null
        ? round2((typeScore || 0) + (roleScore || 0))
        : null;

  
  const itemRows = cfg.activityItems.map((item, index) => ({
    label: `${index + 1}. ${
      cfg.scoreInfo?.[`scientificActivity.${item.key}`]?.label || item.key
    }`,
    score: typeof sa[item.key] === "number" ? sa[item.key] : null,
    max: item.max,
    notes: orDash(noteLinesOf(ev, `scientificActivity.${item.key}`)),
  }));

  
  const rows = [
    {
      isSection: true,
      label: "أ- النشر العلمي الدولي",
      score:
        typeof ev.councilApprovedResearchScore === "number"
          ? ev.councilApprovedResearchScore
          : null,
      max: cfg.limits.publishing,
      notes: [],
    },
    ...buildSectionAResearchRows({ app, evaluation: ev, maxOf }),
    {
      isSection: true,
      label: "ب- التقييم العلمي للبحوث الدولية",
      score: researchEvalTotal,
      max: cfg.limits.researchEvaluation.total,
      notes: [],
    },
    {
      label:
        cfg.researchDetail?.kind === "table"
          ? "1. درجة جدول الربع لكل بحث (Q1/وحيد/متخصص = 7 — الدور داخل الجدول)"
          : "1. أبحاث منشورة في مجلات دولية أو أقسام متخصصة (Scopus/WOS = 3، مجلس 4-7 = 2، مجلس 1-3 = 1)",
      score: typeScore,
      max: cfg.limits.researchEvaluation.researchTypeScore,
      notes: orDash(noteLinesOf(ev, "internationalResearchEvaluationScore.researchTypeScore")),
    },
    ...(cfg.limits.researchEvaluation.researchRoleScore > 0
      ? [
          {
            label: "2. نصف درجة للباحث الوحيد أو الباحث المراسل (0.5 لكل بحث، بحد أقصى 3)",
            score: roleScore,
            max: cfg.limits.researchEvaluation.researchRoleScore,
            notes: orDash(
              noteLinesOf(ev, "internationalResearchEvaluationScore.researchRoleScore"),
            ),
          },
        ]
      : []),
    {
      isSection: true,
      label: "ج- النشاط العلمي والمجتمعي",
      score: typeof sa.total === "number" ? sa.total : null,
      max: cfg.limits.activity.total,
      notes: [],
    },
    ...itemRows,
  ];

  const total =
    typeof ev.finalScore === "number"
      ? ev.finalScore
      : rows.some((row) => row.isSection && typeof row.score === "number")
        ? round2(
            rows
              .filter((row) => row.isSection)
              .reduce((sum, row) => sum + (row.score || 0), 0),
          )
        : null;

  return { rows, total };
};

const APPLICATION_POPULATE = {
  path: "awardId",
  select: "title type category startDate year",
  populate: [{ path: "type", select: "title" }, { path: "category", select: "title" }],
};


const loadFromDb = async ({ applicationId }) => {
  const Application = tryModel(modelName("Application"));
  if (!Application) throw httpError(500, "INTERNAL_ERROR");
  const Evaluation = tryModel(modelName("Evaluation"));

  const [app, evals] = await Promise.all([
    Application.findById(applicationId)
      .populate(APPLICATION_POPULATE)
      .populate(applicantPopulate("fullName name NID college department"))
      
      .populate(judgePopulate("fullName name phoneNumber NID scientificDegree"))
      .lean(),
    Evaluation
      ? Evaluation.find({ application: applicationId })
          .select("statusOfJudgment evaluation judgeId updatedAt")
          .populate({
            path: "judgeId",
            select: "fullName name phoneNumber NID scientificDegree college",
            populate: { path: "college", select: "title" },
          })
          .lean()
      : [],
  ]);

  if (!app) throw httpError(404, "APPLICATION_NOT_FOUND");
  if (!Evaluation) throw httpError(500, "INTERNAL_ERROR");

  const evaluationSchema = Evaluation.schema.path("evaluation").schema;
  const maxOf = (dottedPath) => evaluationSchema.path(dottedPath)?.options?.max ?? null;
  return { app, sector: SECTOR, evals, maxOf };
};

const safeSegment = (value) =>
  String(value).replace(/[^\w\u0600-\u06FF-]+/g, "_").replace(/^_+|_+$/g, "");



const resolveViewer = ({ isSupervisor, user, userId, app, active }) => {
  if (isSupervisor) {
    const averaged = deepAverage(active.map((e) => e.evaluation));
    return {
      
      evaluation: averaged
        ? {
            ...averaged,
            notes: mergeJudgesNotes(active.map((e) => e.evaluation)),
            noteLines: mergeJudgesNoteLines(active.map((e) => e.evaluation)),
          }
        : averaged,
      judgesCount: active.length,
      judgeName: "",
      judgesInfo: [],
      signatures: [{ name: personName(user), title: HEAD_SIGNATURE_TITLE }],
    };
  }

  const mine = active.find((e) => sid(e.judgeId) === userId);
  const assigned = (app.judgmentIds || []).find((j) => sid(j) === userId);
  if (!mine && !assigned) throw httpError(403, "REPORT_GENERATE_FORBIDDEN");

  const judgeDoc = mine?.judgeId || assigned || user;
  const judgeName = personName(mine?.judgeId) || personName(assigned) || personName(user);
  const judgeRows = [judgeInfoRow(judgeDoc)].filter(Boolean);
  return {
    evaluation: mine?.evaluation,
    judgesCount: 1,
    judgeName,
    judgesInfo: judgeRows,
    signatures: [{ name: judgeName, title: JUDGE_SIGNATURE_TITLE }],
  };
};

const buildEvaluationHtml = async ({ applicationId, user, evaluationOverride }) => {
  const userId = sid(user?._id || user?.id);
  const isSupervisor = SUPERVISOR_ROLES.includes(user?.role);
  if (!isSupervisor && user?.role !== "judge") throw httpError(403, "REPORT_GENERATE_FORBIDDEN");
  if (!mongoose.Types.ObjectId.isValid(applicationId)) throw httpError(400, "INVALID_ID");

  
  const fontCssPromise = loadFontCss();
  const logoPromise = loadLogoDataUri();

  const { app, sector, evals, maxOf } = await loadFromDb({ applicationId });

  if (app.status === STATUS.DRAFT) throw httpError(403, "REPORT_GENERATE_FORBIDDEN");

  const award = app.awardId || {};
  const prize = PRIZES[award.type?.title];
  if (!prize) throw httpError(400, "PRIZE_UNSUPPORTED");

  
  const active = evals.filter((e) => e.statusOfJudgment !== REPLACED_STATUS);
  const viewer = resolveViewer({
    isSupervisor,
    user,
    userId,
    app,
    active,
  });
  const { judgesCount, judgeName, judgesInfo, signatures } = viewer;
  
  const evaluation = evaluationOverride ?? viewer.evaluation;
  // لا يوجد تقييم محفوظ ⇒ لا معنى لتوليد استمارة فارغة؛ نرجع خطأ واضحًا
  // بدل 500 أو PDF فارغ.
  if (!evaluation) throw httpError(409, "EVALUATION_NOT_FOUND");

  const applicantInfo = app.applicantInfo || app.applicantId || {};
  const [fontCss, logo] = await Promise.all([fontCssPromise, logoPromise]);

  const human = buildEncouragingHumanRows({ evaluation, app, maxOf });

  
  const period =
    award.year ||
    [award.startDate, award.endDate]
      .filter(Boolean)
      .map((d) => new Date(d).getFullYear())
      .filter(Boolean)
      .join(" - ");
  const reportTitle = `استمارة تقييم لنيل ${(award.title || "").trim()}`;
  const fieldLine = `في مجال: ${award.category?.title || CATEGORY_TITLE}`;
  const cycleLine = period ? `دورة الجائزة: ${period}` : "";
  const dateLine = `التاريخ: ${formatArabicDate()}`;

  const rows = human.rows;
  
  const totalScore = human
    ? human.total
    : (typeof evaluation?.finalScore === "number" ? evaluation.finalScore : null);

  const html = buildReportHtml({
    fontCss,
    logo,
    universityName: UNIVERSITY_NAME,
    departmentName: DEPARTMENT_NAME,
    reportTitle,
    fieldLine,
    cycleLine,
    dateLine,
    applicantName: docName(personName(applicantInfo)),
    referenceCode: app.referenceCode || "",
    college: titleOf(applicantInfo.college),
    department: titleOf(applicantInfo.department),
    nid: applicantInfo.NID || "",
    isSupervisor,
    judgesCount,
    judgesInfo,
    rows,
    total: {
      score: totalScore,
      max: maxOf("finalScore") ?? 100,
    },
    signatures,
  });

  
  
  
  const ref = safeSegment(app.referenceCode || app._id || applicationId);
  const kind = isSupervisor ? "supervisor" : "judge";
  const ownerSegment =
    safeSegment(isSupervisor ? personName(user) : judgeName) || safeSegment(userId);
  const slot = `${ref}-${kind}-${ownerSegment || "report"}`;

  
  const applicantUpdated = (applicantInfo && typeof applicantInfo === "object" && applicantInfo.updatedAt)
    ? new Date(applicantInfo.updatedAt).getTime()
    : 0;
  const stamp = Math.max(
    REPORT_LAYOUT_EPOCH,
    new Date(app.updatedAt || 0).getTime(),
    ...active.map((e) => new Date(e.updatedAt || 0).getTime()),
    applicantUpdated,
  );

  return {
    html,
    waitForNetwork: !fontCss,
    filename: `${slot}.pdf`,
    meta: { app, sector, kind, slot, prizeKey: PRIZE_KEY, stamp },
  };
};

const createEvaluationPdfBuffer = async (params) => {
  const { html, waitForNetwork, filename, meta } = await buildEvaluationHtml(params);

  
  if (meta.stamp) {
    const existingPath = path.join(PROJECT_ROOT, OUTPUT_DIR, `${meta.slot}.pdf`);
    try {
      const stat = await fs.promises.stat(existingPath);
      if (stat.mtimeMs >= meta.stamp) {
        return { buffer: await fs.promises.readFile(existingPath), filename, meta };
      }
    } catch {
      
    }
  }

  return { buffer: await renderPdfCached(html, waitForNetwork), filename, meta };
};

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const writePdfFile = async ({ buffer, outputDir, slot }) => {
  await fs.promises.mkdir(outputDir, { recursive: true });

  const write = async (fileName) => {
    const filePath = path.join(outputDir, fileName);
    await fs.promises.writeFile(filePath, buffer);
    return { fileName, filePath };
  };

  try {
    return await write(`${slot}.pdf`);
  } catch (err) {
    
    if (err.code !== "EBUSY" && err.code !== "EPERM") throw err;
    for (let counter = 2; ; counter += 1) {
      const candidate = `${slot}-${counter}.pdf`;
      try {
        return await write(candidate);
      } catch (inner) {
        if (inner.code !== "EBUSY" && inner.code !== "EPERM") throw inner;
      }
    }
  }
};


const upsertReportRecord = async ({ application, storedFileName, slot, outputDir, createdBy }) => {
  const fields = {
    awardId: application.awardId?._id || application.awardId,
    applicantId: application.applicantId?._id || application.applicantId,
    applicationId: application._id,
    createdBy: createdBy || null,
    type: application.awardId?.type?._id || application.awardId?.type,
    category: application.awardId?.category?._id || application.awardId?.category,
    fileType: "generated",
    filename: storedFileName,
  };

  
  const slotPattern = new RegExp(`(^|/)${escapeRegex(slot)}(-\\d+)?\\.pdf$`);
  const existing = await Report.find({
    applicationId: application._id,
    fileType: { $ne: "upload" },
    filename: slotPattern,
  }).sort({ createdAt: 1 });

  if (!existing.length) return Report.create(fields);

  const [primary, ...duplicates] = existing;
  const previousFilename = primary.filename;

  await primary.set(fields).save();
  if (duplicates.length) {
    await Report.deleteMany({ _id: { $in: duplicates.map((d) => d._id) } });
  }

  
  const staleFiles = [previousFilename, ...duplicates.map((d) => d.filename)].filter(
    (name) => name && name !== storedFileName,
  );
  await Promise.all(staleFiles.map((name) => safeUnlink(path.join(outputDir, path.basename(name)))));

  return primary;
};

const saveEvaluationPdf = async ({ buffer, meta, createdBy }) => {
  const relDir = OUTPUT_DIR;
  if (!relDir) throw httpError(500, "INTERNAL_ERROR");

  const outputDir = path.join(PROJECT_ROOT, relDir);
  const standardPath = path.join(outputDir, `${meta.slot}.pdf`);
  const existedBefore = await fileExists(standardPath);

  const { fileName, filePath } = await writePdfFile({ buffer, outputDir, slot: meta.slot });

  try {
    await upsertReportRecord({
      application: meta.app,
      storedFileName: `${relDir}/${fileName}`,
      slot: meta.slot,
      outputDir,
      createdBy,
    });
  } catch (err) {
    
    if (!(existedBefore && filePath === standardPath)) await safeUnlink(filePath);
    throw err;
  }

  return { fileName, filePath };
};

const generateEvaluationReportPDF = async (req, res) => {
  try {
    const { applicationId } = req.params;
    if (!applicationId) {
      return res.status(400).json({ success: false, code: "APPLICATION_ID_REQUIRED", ...GLOBAL_ERRORS.APPLICATION_ID_REQUIRED });
    }

    const { buffer, filename, meta } = await createEvaluationPdfBuffer({
      applicationId,
      user: req.user,
    });

    
    
    saveEvaluationPdf({
      buffer,
      meta,
      createdBy: req.user._id || req.user.id,
    }).catch((err) =>
      console.error("فشل حفظ استمارة التقييم:", err?.message),
    );

    res.set({
      "Content-Type": "application/pdf",
      "Content-Length": buffer.length,
      "Content-Disposition": `attachment; filename="report.pdf"; filename*=UTF-8''${encodeURIComponent(filename)}`,
    });
    return res.send(buffer);
  } catch (err) {
    if (err.status && err.code) {
      return res.status(err.status).json({ success: false, code: err.code, ...GLOBAL_ERRORS[err.code] });
    }
    console.error("خطأ في إنشاء استمارة التقييم:", err?.message);
    return res.status(500).json({ success: false, code: "REPORT_GENERATE_FAILED", ...GLOBAL_ERRORS.REPORT_GENERATE_FAILED });
  }
};

const generateEncouragingHumanReportPDF = (req, res) =>
  generateEvaluationReportPDF(req, res);

"use strict";




const os = require("os");
const crypto = require("crypto");

const { getBrowser, closeBrowser } = require("../../pdfBrowser");




const FONT_CSS_URL = "https://fonts.googleapis.com/css2?family=Cairo:wght@200..1000&display=swap";
const FONT_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
const FONT_FETCH_TIMEOUT_MS = 8000;
const FONT_RETRY_MS = 60000;
const FONT_URL_PATTERN = /url\((https:[^)]+)\)/g;

let fontCssPromise = null;
let fontFailedAt = 0;

const fetchFontCss = async () => {
  const options = { headers: { "User-Agent": FONT_UA }, signal: AbortSignal.timeout(FONT_FETCH_TIMEOUT_MS) };
  const fetchOk = async (url) => {
    const response = await fetch(url, options);
    if (!response.ok) throw new Error(`HTTP ${response.status} من ${new URL(url).host}`);
    return response;
  };

  const css = await (await fetchOk(FONT_CSS_URL)).text();
  const urls = [...new Set([...css.matchAll(FONT_URL_PATTERN)].map((m) => m[1]))];
  if (!urls.length) throw new Error("لا توجد ملفات خط في رد Google Fonts");

  const dataUris = new Map(
    await Promise.all(
      urls.map(async (url) => {
        const buffer = Buffer.from(await (await fetchOk(url)).arrayBuffer());
        return [url, `data:font/woff2;base64,${buffer.toString("base64")}`];
      }),
    ),
  );
  return css.replace(FONT_URL_PATTERN, (_, url) => `url(${dataUris.get(url)})`);
};


const loadFontCss = async () => {
  if (!fontCssPromise && Date.now() - fontFailedAt > FONT_RETRY_MS) {
    fontCssPromise = fetchFontCss().catch((err) => {
      console.warn(`⚠️ فشل تحميل خط Cairo: ${err.message}`);
      fontCssPromise = null;
      fontFailedAt = Date.now();
      return "";
    });
  }
  return fontCssPromise ?? "";
};

loadFontCss(); 


const REMOTE_FONT_LINKS = `
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700&display=swap" rel="stylesheet" />`;


const CONCURRENCY = Math.max(
  1,
  Number.parseInt(process.env.PDF_CONCURRENCY, 10) || Math.min(4, os.cpus().length),
);
const waiting = [];
let running = 0;


const withSlot = async (task) => {
  if (running >= CONCURRENCY) await new Promise((resolve) => waiting.push(resolve));
  else running += 1;

  try {
    return await task();
  } finally {
    
    const next = waiting.shift();
    if (next) next();
    else running -= 1;
  }
};


const PAGE_W = 726;
const PAGE_H = 1061;
const MIN_ZOOM = 0.75;

const countPages = (buffer) => (buffer.toString("latin1").match(/\/Type\s*\/Page(?!s)/g) || []).length;

const pageToPdf = async (page, zoom) => {
  await page.evaluate((z) => {
    document.body.style.zoom = String(z);
  }, zoom);
  return Buffer.from(await page.pdf({ printBackground: true, preferCSSPageSize: true }));
};


const fitToSinglePage = async (page) => {
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  if (height <= PAGE_H) return pageToPdf(page, 1);

  const zoom = Math.floor((PAGE_H / height) * 0.98 * 100) / 100;
  if (zoom < MIN_ZOOM) return pageToPdf(page, 1);

  const fitted = await pageToPdf(page, zoom);
  if (countPages(fitted) <= 1) return fitted;

  const smallest = await pageToPdf(page, MIN_ZOOM);
  return countPages(smallest) <= 1 ? smallest : pageToPdf(page, 1);
};


const renderPdf = (html, waitForNetwork) =>
  withSlot(async () => {
    const browser = await getBrowser();
    const page = await browser.newPage();
    try {
      await page.setViewport({ width: PAGE_W, height: PAGE_H });
      await page.setContent(html, {
        waitUntil: waitForNetwork ? "networkidle2" : "domcontentloaded",
        timeout: 60000,
      });
      await page.evaluate("document.fonts.ready");
      return await fitToSinglePage(page); 
    } finally {
      await page.close().catch(() => {});
    }
  });



const CACHE_MAX = Math.max(0, Number.parseInt(process.env.PDF_CACHE_MAX, 10) || 50);
const pdfCache = new Map();

const renderPdfCached = (html, waitForNetwork) => {
  if (!CACHE_MAX) return renderPdf(html, waitForNetwork);

  const key = crypto.createHash("sha1").update(html).digest("hex");

  const hit = pdfCache.get(key);
  if (hit) {
    
    pdfCache.delete(key);
    pdfCache.set(key, hit);
    return hit;
  }

  const pending = renderPdf(html, waitForNetwork).catch((err) => {
    pdfCache.delete(key);
    throw err;
  });
  pdfCache.set(key, pending);
  if (pdfCache.size > CACHE_MAX) pdfCache.delete(pdfCache.keys().next().value);
  return pending;
};

module.exports = {
  generateEncouragingHumanReportPDF,
  createEvaluationPdfBuffer,
  buildEvaluationHtml,
  buildReportHtml,
  buildEncouragingHumanRows,
  saveEvaluationPdf,
  PRIZES,
  OUTPUT_DIRS: { Encouraging_Human: OUTPUT_DIR },
  modelName,
  loadFontCss,
  REMOTE_FONT_LINKS,
  getBrowser,
  closeBrowser,
  renderPdf,
  renderPdfCached,
  withSlot,
  PAGE_W,
  PAGE_H,
};
