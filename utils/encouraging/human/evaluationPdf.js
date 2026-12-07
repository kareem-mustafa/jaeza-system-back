"use strict";

// استمارة تقييم جائزة التشجيعية — قطاع العلوم الإنسانية والتربوية والتجارية -> PDF
// نسخة الجائزة الخاصة: العنوان والسنة من بيانات الجائزة + HTML builder + الكاش وepoch.
// المتصفح والخط وعرض PDF في البنية المشتركة (utils/pdfRender.js) — لا تعرف أي جائزة.

const fs = require("fs");
const path = require("path");
const mongoose = require("mongoose");
const { GLOBAL_ERRORS } = require("../../../errors/encouraging/human");

const Report = require("../../../models/global/Report");
const { applicantPopulate, judgePopulate } = require("./academicRefs");
const { safeUnlink } = require("./files");
const { STATUS } = require("./applicationStatus");
const {
  loadFontCss,
  REMOTE_FONT_LINKS,
  renderPdfCached,
  PAGE_W,
  PAGE_H,
} = require("./pdfRender");

const PROJECT_ROOT = path.join(__dirname, "../../../");
const EMPTY = "—";

// إصدار تصميم الاستمارة: أي PDF اتولّد قبل هذا التاريخ بيتولّد من جديد بالكود الحالي
// (الملف المتخزن كان بيرجع زي ما هو لأن الكاش بيقارن وقت تعديل البيانات بس).
// عند أي تغيير في شكل الاستمارة يُرفع هذا التاريخ.
const REPORT_LAYOUT_EPOCH = Date.parse("2026-12-06T00:00:00Z") || 0;

// ───────── الإعدادات ─────────

const PRIZES = {
  "جائزة الجامعة التشجيعية": { key: "Encouraging", short: "التشجيعية" },
};

const SECTOR = "Human";
const OUTPUT_DIR = "generated-files/encouraging/human";

const JUDGE_SIGNATURE_TITLE = "توقيع المحكّم";
const HEAD_SIGNATURE_TITLE = "توقيع رئيس اللجنة";
const CATEGORY_TITLE = "العلوم الإنسانية والتربوية والتجارية";
const PRIZE_KEY = "Encouraging";

// ترويسة الاستمارة (اسم الجامعة والإدارة جنب اللوجو)
const UNIVERSITY_NAME = "جامعة قنا";
const DEPARTMENT_NAME = "إدارة الدراسات العليا والبحوث";

// مسار اللوجو (يتضمّن base64 بدون شبكة): من جذر المشروع، أو بجانب الملف كاحتياطي
const LOGO_CANDIDATES = [
  path.join(PROJECT_ROOT, "utils/assets/logo.png"),
  path.join(__dirname, "assets/logo.png"),
];

const REPLACED_STATUS = "مستبدل";
const SUPERVISOR_ROLES = ["supervisor", "admin"];

const modelName = (kind) => `Encouraging${kind}HumanSector`;
const tryModel = (name) => mongoose.models[name] || null;

// المفتاح = آخر جزء من مسار الدرجة
const LABELS = {
  hindexScore: "عدد H-index",
  citationsScore: "معدل عدد الاستشهادات Citations",
  researchRoleScore: "دور الباحث (باحث أول / باحث مراسل)",
  quartileScore: "تصنيف المجلة (Quartile)",
  publicationTierScore: "مستوى النشر الدولي",
  awardsGrantsPatents: "الجوائز والمنح وبراءات الاختراع",
  scientificBodyMembership: "عضوية الهيئات العلمية",
  conferenceParticipation: "المشاركة في المؤتمرات والمعارض",
  thesisSupervision: "الإشراف على الرسائل العلمية",
  publishedWorks: "المؤلفات العلمية المنشورة",
  reviewActivities: "التحكيم العلمي",
  fundedResearch: "الأبحاث الممولة",
  academicActivities: "الأنشطة الأكاديمية (إشراف / مؤلفات / تحكيم)",
  communityActivities: "الأنشطة المجتمعية",
  communityActivitySub: "الأنشطة المجتمعية",
  communityActivitiesSub: "الأنشطة المجتمعية",
  administrativePositions: "المناصب الإدارية",
  combinedGroupScore: "المجموعة المجمعة (المؤلفات + التحكيم + الترجمة + المشروعات)",
  publicationsScore: "المؤلفات العلمية",
  reviewActivitiesScore: "أنشطة التحكيم",
  translationWorksScore: "تحقيق وترجمة كتب",
  fundedResearchScore: "المشروعات البحثية الممولة",
  fundedResearchProjects: "المشروعات البحثية الممولة",
  studyPrograms: "إعداد وتنفيذ البرامج الدراسية",
  nationalProjects: "المشاريع القومية",
  caravansConsultations: "القوافل / الاستشارات / الخدمات",
  communityPrograms: "برامج ذات مردود مجتمعي",
  charitableAssociations: "الجمعيات الخيرية / المنظمات المدنية",
  publicServiceWorks: "أعمال الخدمة العامة",
  qualityActivities: "أعمال الجودة",
  universityActivities: "الأنشطة الجامعية",
  studentCommunityActivities: "الأنشطة الطلابية والمجتمعية",
  publishedWorks_reviewActivities_fundedResearch_bookTranslation:
    "المؤلفات والتحكيم والأبحاث الممولة وترجمة الكتب",
  publishedWorks_reviewActivities_thesisSupervision: "المؤلفات والتحكيم والإشراف على الرسائل",
};


// ───────── عمود "ملاحظات" — ملاحظات المحكّم فقط ─────────

const getPath = (obj, dotted) => dotted.split(".").reduce((value, key) => value?.[key], obj);

// لا يُترك عمود ملاحظات البند فارغًا أبدًا
const orDash = (lines) => {
  const clean = lines.filter(Boolean);
  return clean.length ? clean : [EMPTY];
};

// ملاحظة البند المحفوظة في evaluation.notes (بالمسار الكامل أو بالمفتاح الأخير)
const itemNoteOf = (evaluation, dottedPath) => {
  const notes = evaluation?.notes;
  if (!notes || typeof notes !== "object" || Array.isArray(notes)) return "";
  const leaf = String(dottedPath.split(".").pop());
  return String(notes[dottedPath] ?? notes[leaf] ?? "").trim();
};

// ملاحظات المشرف = ملاحظات المحكّمين اللي كتبوها فقط (مدمجة وبدون تكرار)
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



// ───────── Helpers عامة ─────────

const httpError = (status, code) =>
  Object.assign(new Error(GLOBAL_ERRORS[code]?.message || code), { status, code });

const round2 = (n) => Math.round(n * 100) / 100;
const sid = (value) => String(value?._id ?? value?.id ?? value ?? "");
const personName = (person) => person?.fullName || person?.name || "";
// اسم الكلية/القسم سواء جاي object متعمل له populate أو نص
const titleOf = (ref) =>
  !ref ? "" : typeof ref === "string" ? "" : ref.title || ref.name || "";

const fileExists = (filePath) =>
  fs.promises.access(filePath).then(
    () => true,
    () => false,
  );

// اللوجو كـ data URI (يتحمّل مرة واحدة ويتكاش؛ لو مش موجود نرجع null)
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
      // جرّب المكان التالي
    }
  }
  logoCache = null;
  return logoCache;
};

const formatArabicDate = (date = new Date()) =>
  date.toLocaleDateString("ar-EG-u-nu-latn", { day: "numeric", month: "long", year: "numeric" });

// ───────── الـ HTML (اللوجو والخط مضمّنين base64، بدون شبكة) ─────────

// ينفّذ escape للنص، وتظهر القيمة الفاضية "—"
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

// يضيف "د/" قبل الاسم إذا لم يكن له لقب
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
`;

const renderRow = (row) => `
  <tr class="${row.isSection ? "section" : ""}">
    <td>${escapeHtml(row.label)}</td>
    <td class="score">${formatNumber(row.max)}</td>
    <td class="score">${formatNumber(row.score)}</td>
    <td class="notes">${(row.notes || []).map(escapeHtml).join("<br>")}</td>
  </tr>`;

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

/* بيانات المحكّم: اسم/تليفون/رقم قومي/درجة/كلية */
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


// متوسط كل القيم الرقمية (حتى المتداخلة) بين أكثر من تقييم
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
      // متوسط العناصر المرتبطة بنفس المعرّف (مثل researchScores لكل بحث)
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
        // الملاحظات نصوص فلا تُمتوسط؛ تُجمع صياغاتها المميزة في ملاحظة واحدة
        const notes = [
          ...new Set(
            items.map((item) => String(item?.note ?? "").trim()).filter(Boolean),
          ),
        ];
        return {
          researchId: items[0].researchId ?? items[0]._id,
          ...deepAverage(items),
          ...(notes.length ? { note: notes.join(" | ") } : {}),
        };
      });
    }
  }
  return result;
};


/* ───────── استمارة الجائزة (العلوم الإنسانية) ───────── */

// التشجيعية (Z2): أ = 45، ب = 15، ج = 40
const buildEncouragingHumanRows = ({ evaluation, app }) => {
  const cfg = require("./scoringConfig");
  const ev = evaluation || {};
  const sa = ev.scientificActivity || {};
  void app;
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

  // ملاحظات المحكّم للبند فقط — من غير جداول المرجع ولا أي نص تلقائي
  const itemRows = cfg.activityItems.map((item, index) => ({
    label: `${index + 1}. ${
      cfg.scoreInfo?.[`scientificActivity.${item.key}`]?.label || item.key
    }`,
    score: typeof sa[item.key] === "number" ? sa[item.key] : null,
    max: item.max,
    notes: orDash([itemNoteOf(ev, `scientificActivity.${item.key}`)]),
  }));

  // صفوف العناوين (أ، ب، ج) بدون ملاحظات — زي الاستمارة الرسمية
  const rows = [
    {
      isSection: true,
      label: "أ- النشر العلمي الدولي (45)",
      score:
        typeof ev.councilApprovedResearchScore === "number"
          ? ev.councilApprovedResearchScore
          : null,
      max: cfg.limits.publishing,
      notes: [],
    },
    {
      isSection: true,
      label: "ب- التقييم العلمي للبحوث الدولية (15)",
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
      notes: orDash([itemNoteOf(ev, "internationalResearchEvaluationScore.researchTypeScore")]),
    },
    ...(cfg.limits.researchEvaluation.researchRoleScore > 0
      ? [
          {
            label: "2. نصف درجة للباحث الوحيد أو الباحث المراسل (0.5 لكل بحث، بحد أقصى 3)",
            score: roleScore,
            max: cfg.limits.researchEvaluation.researchRoleScore,
            notes: orDash([
              itemNoteOf(ev, "internationalResearchEvaluationScore.researchRoleScore"),
            ]),
          },
        ]
      : []),
    {
      isSection: true,
      label: "ج- النشاط العلمي والمجتمعي (40)",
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



// الطلب والتقييمات بالتوازي (قطاع الإنسانيات فقط — الجائزة هنا قطاع واحد)
const loadFromDb = async ({ applicationId }) => {
  const Application = tryModel(modelName("Application"));
  if (!Application) throw httpError(500, "INTERNAL_ERROR");
  const Evaluation = tryModel(modelName("Evaluation"));

  const [app, evals] = await Promise.all([
    Application.findById(applicationId)
      .populate(APPLICATION_POPULATE)
      .populate(applicantPopulate("fullName name NID college department"))
      // بيانات المحكّم كاملة لجدول الاستمارة (اسم/تليفون/رقم قومي/درجة/كلية)
      .populate(judgePopulate("fullName name phoneNumber NID scientificDegree"))
      .lean(),
    Evaluation
      ? Evaluation.find({ application: applicationId })
          .select("statusOfJudgment evaluation judgmentId updatedAt")
          .populate({
            path: "judgmentId",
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


// يحدد مَن يطلب التقرير: المشرف يرى المتوسط، والمحكّم يرى تقييمه هو فقط.
// judgesInfo = جدول بيانات المحكّم آخر الاستمارة (يظهر في تقرير المحكّم فقط).
const resolveViewer = ({ isSupervisor, user, userId, app, active }) => {
  if (isSupervisor) {
    const averaged = deepAverage(active.map((e) => e.evaluation));
    return {
      // الدرجات متوسط، والملاحظات = اللي كتبها المحكّمون فقط
      evaluation: averaged
        ? { ...averaged, notes: mergeJudgesNotes(active.map((e) => e.evaluation)) }
        : averaged,
      judgesCount: active.length,
      judgeName: "",
      judgesInfo: [],
      signatures: [{ name: personName(user), title: HEAD_SIGNATURE_TITLE }],
    };
  }

  const mine = active.find((e) => sid(e.judgmentId) === userId);
  const assigned = (app.judgmentIds || []).find((j) => sid(j) === userId);
  if (!mine && !assigned) throw httpError(403, "REPORT_GENERATE_FORBIDDEN");

  const judgeDoc = mine?.judgmentId || assigned || user;
  const judgeName = personName(mine?.judgmentId) || personName(assigned) || personName(user);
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

  // الخط واللوجو غير مضمّنين في الداتا، فنبدأ تحميلهم بالتوازي مع الـqueries
  const fontCssPromise = loadFontCss();
  const logoPromise = loadLogoDataUri();

  const { app, sector, evals, maxOf } = await loadFromDb({ applicationId });

  if (app.status === STATUS.DRAFT) throw httpError(403, "REPORT_GENERATE_FORBIDDEN");

  const award = app.awardId || {};
  const prize = PRIZES[award.type?.title];
  if (!prize) throw httpError(400, "PRIZE_UNSUPPORTED");

  // المحكّم "المستبدل" يُستبعد من المتوسط
  const active = evals.filter((e) => e.statusOfJudgment !== REPLACED_STATUS);
  const viewer = resolveViewer({
    isSupervisor,
    user,
    userId,
    app,
    active,
  });
  const { judgesCount, judgeName, judgesInfo, signatures } = viewer;
  // تمرّر المعاينة (previewHumanPdf) تقييمًا محسوبًا حالًّا بدل المخزّن حتى لا يحتوي finalScore قديمًا
  const evaluation = evaluationOverride ?? viewer.evaluation;

  const applicantInfo = app.applicantInfo || app.applicantId || {};
  const [fontCss, logo] = await Promise.all([fontCssPromise, logoPromise]);

  const human = buildEncouragingHumanRows({ evaluation, app });

  // الترويسة من بيانات الجائزة: العنوان + المجال + دورة الجائزة + التاريخ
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
  // الإجمالي من نفس أ + ب + ج المعروضين فوق؛ وإلا finalScore المخزّن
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

  // slot = اسم الملف بدون الامتداد: «{رقم الطلب}-{نوع التقرير}-{اسم المولِّد}»
  // اسم المحكّم/المشرف جزء من الاسم — كل مستخدم ليه ملفه، وإعادة التوليد/الرفع
  // لنفس المستخدم تستبدل ملفه هي بس (overwrite لكل مستخدم).
  const ref = safeSegment(app.referenceCode || app._id || applicationId);
  const kind = isSupervisor ? "supervisor" : "judge";
  const ownerSegment =
    safeSegment(isSupervisor ? personName(user) : judgeName) || safeSegment(userId);
  const slot = `${ref}-${kind}-${ownerSegment || "report"}`;

  // أحدث وقت لتغيّر الطلب أو التقييمات — يُقارن بوقت الملف لإعادة استخدامه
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

  // لو الملف موجود ولم يتغيّر الطلب ولا التقييمات بعده → نعيده بدل إعادة التوليد
  if (meta.stamp) {
    const existingPath = path.join(PROJECT_ROOT, OUTPUT_DIR, `${meta.slot}.pdf`);
    try {
      const stat = await fs.promises.stat(existingPath);
      if (stat.mtimeMs >= meta.stamp) {
        return { buffer: await fs.promises.readFile(existingPath), filename, meta };
      }
    } catch {
      // لا يوجد ملف سابق → نولّد واحدًا
    }
  }

  return { buffer: await renderPdfCached(html, waitForNetwork), filename, meta };
};

// ───────── الحفظ: ملف على الديسك + سجل Report ─────────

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
    // ملف مغلق (ويندوز): نحفظ باسم بديل قصير (-2، -3، ...) بدون timestamp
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

// يحدّث سجل الـslot الموجود (ويحذف المكرر وملفاته القديمة) أو ينشئ جديدًا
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

  // الاسم الأساسي أو النسخة البديلة (-2، -3، ...)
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

  // الحذف بعد نجاح الـDB كي لا يشير السجل إلى ملف حُذف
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
    // إذا فشل السجل نحذف الملف الجديد (إلّا إذا كان يستبدل ملفًا قديمًا سليمًا)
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

    // الحفظ (ديسك + DB) في الخلفية ولا ينتظر المستخدم
    // createdBy = الطالب: المحكّم يشوف التقارير اللى هو أنشأها فقط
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



// ───────── نقطة الدخول للجائزة ─────────

const generateEncouragingHumanReportPDF = (req, res) =>
  generateEvaluationReportPDF(req, res);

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
};