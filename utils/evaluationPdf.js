"use strict";

// استمارة تقييم الجوائز (Appreciation | Encouraging | Superiority) -> PDF
// الاستدعاء: generateEvaluationReportPDF(req, res, prizeKey)

const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const puppeteer = require("puppeteer");
const mongoose = require("mongoose");
const { GLOBAL_ERRORS } = require("../config/formRules");

const Report = require("../models/global/Report");
const { applicantPopulate, judgePopulate, academicTitle, withApplicantFirst } = require("../utils/academicRefs");
const { safeUnlink } = require("../utils/files");
const { STATUS } = require("../utils/applicationStatus");

const PROJECT_ROOT = path.join(__dirname, "../");
const EMPTY = "—";

// إصدار تصميم الاستمارة: أي PDF اتولّد قبل هذا التاريخ بيتولّد من جديد بالكود الحالي
// (الملف المتخزن كان بيرجع زي ما هو لأن الكاش بيقارن وقت تعديل البيانات بس).
// عند أي تغيير في شكل الاستمارة يُرفع هذا التاريخ.
const REPORT_LAYOUT_EPOCH = Date.parse("2026-11-21T18:00:00Z") || 0;

// ───────── الإعدادات ─────────

const PRIZES = {
  "جائزة الجامعة التقديرية": { key: "Appreciation", short: "التقديرية" },
  "جائزة الجامعة التشجيعية": { key: "Encouraging", short: "التشجيعية" },
  "جائزة الجامعة للتفوق": { key: "Superiority", short: "للتفوق" },
};

const SECTORS = ["General", "Human"];

// مثال: Appreciation_General -> generated-files/appreciation/general
const layoutKey = (prizeKey, sector) => `${prizeKey}_${sector}`;
const OUTPUT_DIRS = Object.fromEntries(
  Object.values(PRIZES).flatMap(({ key }) =>
    SECTORS.map((sector) => [
      layoutKey(key, sector),
      `generated-files/${key.toLowerCase()}/${sector.toLowerCase()}`,
    ]),
  ),
);

const JUDGE_SIGNATURE_TITLE = "توقيع المحكّم";
const HEAD_SIGNATURE_TITLE = "توقيع رئيس اللجنة";
const CATEGORY_BY_SECTOR = {
  General: "العلوم والبحث العلمى التطبيقى",
  Human: "العلوم الإنسانية والتربوية والتجارية",
};

const REPLACED_STATUS = "مستبدل";
const SUPERVISOR_ROLES = ["supervisor", "admin"];

const modelName = (prizeKey, kind, sector) => `${prizeKey}${kind}${sector}Sector`;
const tryModel = (name) => mongoose.models[name] || null;

// ───────── تخطيط الاستمارة ─────────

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

const sci = (...keys) => keys.map((k) => `scientificActivity.${k}`);
const ACTIVITY_8 = [
  "awardsGrantsPatents", "scientificBodyMembership", "conferenceParticipation",
  "thesisSupervision", "publishedWorks", "reviewActivities", "fundedResearch",
  "communityActivities",
];

const ACTIVITY_HUMAN = [
  "awardsGrantsPatents", "scientificBodyMembership", "conferenceParticipation",
  "thesisSupervision", "combinedGroupScore", "fundedResearchProjects",
  "studyPrograms", "nationalProjects", "caravansConsultations",
  "communityPrograms", "charitableAssociations", "publicServiceWorks",
  "qualityActivities", "universityActivities", "studentCommunityActivities",
  "administrativePositions",
];

const SCIP = {
  title: "النشر العلمي الدولي (Scopus)",
  total: "scipScore.total",
  rows: ["scipScore.hindexScore", "scipScore.citationsScore"],
};
const COUNCIL = { title: "الأبحاث المعتمدة من المجلس", total: "councilApprovedResearchScore", rows: [] };
const intl = (lastRow) => ({
  title: "التقييم العلمي للأبحاث الدولية",
  total: "internationalResearchEvaluationScore.total",
  rows: [
    "internationalResearchEvaluationScore.researchRoleScore",
    `internationalResearchEvaluationScore.${lastRow}`,
  ],
});
const activity = (rows) => ({ title: "النشاط العلمي", total: "scientificActivity.total", rows });
const activityHuman = (rows) => ({ title: "النشاط العلمي", total: "scientificActivityTotal", rows });

/* ثوابت سقوف استمارة الإنسانية (كانت في utils/superiority/human/evaluationLimits المحذوف — نفس القيم حرفيًا) */
const HUMAN_LIMITS_V2 = { sectionA: 55, councilResearch: { total: 20 }, internationalResearch: { total: 35 }, sectionB: { total: 45 }, awardsGrantsPatents: { total: 7 }, scientificBodyMembership: { total: 7 }, conferenceParticipation: { total: 7 }, thesisSupervision: { total: 7 }, combinedGroupScore: { total: 7 }, block6: { total: 10 }, studyPrograms: { total: 2 }, nationalProjects: { total: 3 }, caravansConsultations: { total: 2 }, communityPrograms: { total: 2 }, charitableAssociations: { total: 2 }, publicServiceWorks: { total: 2 }, qualityActivities: { total: 100 }, universityActivities: { total: 0 }, studentCommunityActivities: { total: 2 }, administrativePositions: { total: 100 }, part2Total: { total: 10 }, scientificActivityTotal: { total: 45 }, finalScore: 100 };

const HUMAN_BLOCKS = [
  { key: "block1", label: "الجوائز والمنح وبراءات الاختراع", max: HUMAN_LIMITS_V2.awardsGrantsPatents.total || HUMAN_LIMITS_V2.awardsGrantsPatents, parts: ["awardsGrantsPatents"] },
  { key: "block2", label: "الانضمام لهيئات النشر الدولية او عضوية الجمعيات العلمية الدولية المتخصصة", max: HUMAN_LIMITS_V2.scientificBodyMembership.total || HUMAN_LIMITS_V2.scientificBodyMembership, parts: ["scientificBodyMembership"] },
  { key: "block3", label: "المشاركة في المؤتمرات الدولية او ورش العمل والمشاركة في المعارض الفنية", max: HUMAN_LIMITS_V2.conferenceParticipation.total || HUMAN_LIMITS_V2.conferenceParticipation, parts: ["conferenceParticipation"] },
  { key: "block4", label: "الإشراف على الرسائل العلمية", max: HUMAN_LIMITS_V2.thesisSupervision.total || HUMAN_LIMITS_V2.thesisSupervision, parts: ["thesisSupervision"] },
  { key: "block5", label: "مؤلفات علمية منشورة في دور نشر دولية، والتحكيم الخارجي للرسائل والكتب، والمشاركة في المشروعات البحثية الممولة، وتحقيق وترجمة الكتب", max: HUMAN_LIMITS_V2.combinedGroupScore.total || HUMAN_LIMITS_V2.combinedGroupScore, parts: ["combinedGroupScore"] },
  { key: "block6", label: "المشاركة في إعداد وتنفيذ البرامج الدراسية والمشروعات القومية، والقوافل والاستشارات والخدمات المجتمعية والثقافية، وأنشطة الجودة والمناصب الإدارية", max: HUMAN_LIMITS_V2.block6.total || HUMAN_LIMITS_V2.block6,
    parts: ["studyPrograms", "nationalProjects", "caravansConsultations", "communityPrograms", "charitableAssociations", "publicServiceWorks", "qualityActivities", "studentCommunityActivities", "administrativePositions"] },
];

const LAYOUTS = {
  Appreciation_General: [
    SCIP,
    activity(sci("awardsGrantsPatents", "scientificBodyMembership", "conferenceParticipation",
      "thesisSupervision", "publishedWorks", "reviewActivities", "fundedResearch")),
    {
      title: "النشاط المجتمعي والمناصب الإدارية",
      total: "communityActivity.total",
      rows: ["communityActivity.communityActivitySub", "communityActivity.administrativePositions"],
    },
  ],
  Appreciation_Human: [
    COUNCIL,
    activity(sci("awardsGrantsPatents", "scientificBodyMembership", "conferenceParticipation",
      "thesisSupervision", "publishedWorks_reviewActivities_fundedResearch_bookTranslation")),
    {
      title: "النشاط المجتمعي والمناصب الإدارية",
      total: "communityActivities.total",
      rows: ["communityActivities.communityActivitiesSub", "communityActivities.administrativePositions"],
    },
  ],
  Encouraging_General: [
    SCIP,
    intl("quartileScore"),
    activity(sci("awardsGrantsPatents", "scientificBodyMembership", "conferenceParticipation",
      "academicActivities", "fundedResearch", "communityActivities")),
  ],
  Encouraging_Human: [
    COUNCIL,
    intl("publicationTierScore"),
    activity(sci("awardsGrantsPatents", "scientificBodyMembership", "conferenceParticipation",
      "publishedWorks_reviewActivities_thesisSupervision", "fundedResearch", "communityActivities")),
  ],
  Superiority_General: [SCIP, intl("quartileScore"), activity(sci(...ACTIVITY_8))],
  Superiority_Human: [COUNCIL, intl("publicationTierScore"), activityHuman(sci(...ACTIVITY_HUMAN))],
};

const ARABIC_LETTERS = ["أ", "ب", "ج", "د", "هـ", "و"];

// ───────── عمود "ملاحظات" — ملاحظات المحكّم فقط (بدون الملاحظات المحسوبة القديمة) ─────────

const getPath = (obj, dotted) => dotted.split(".").reduce((value, key) => value?.[key], obj);

// لا يُترك عمود الملاحظات فارغًا أبدًا
const orDash = (lines) => {
  const clean = lines.filter(Boolean);
  return clean.length ? clean : [EMPTY];
};

const intlResearch = (app) => {
  const value = app.internationalResearchEvaluation;
  return Array.isArray(value) ? value : value?.journals || [];
};

// ملاحظة المحكّم لكل بحث (researchScores[].note)
const researchNoteOf = (evaluation, researchId) => {
  const item = (evaluation?.researchScores || []).find(
    (score) => String(score?.researchId) === String(researchId),
  );
  return (item?.note || "").trim();
};

// نص ملاحظة المحكّم فقط كما كتبها — سطر لكل بحث عليه ملاحظة (بدون تكرار)
const judgeNotesFor = (evaluation, researches) => [
  ...new Set(
    (Array.isArray(researches) ? researches : [])
      .map((research) => researchNoteOf(evaluation, research?._id))
      .filter(Boolean),
  ),
];

// ملاحظة البند المحفوظة في evaluation.notes (بالمسار الكامل أو بالمفتاح الأخير)
const itemNoteOf = (evaluation, dottedPath) => {
  const notes = evaluation?.notes;
  if (!notes || typeof notes !== "object" || Array.isArray(notes)) return "";
  const leaf = String(dottedPath.split(".").pop());
  return String(notes[dottedPath] ?? notes[leaf] ?? "").trim();
};

// صفوف الأبحاث في القطاع العام: ملاحظات المحكّم لكل بحث دولي
const RESEARCH_NOTE_ROWS = ["quartileScore", "researchRoleScore", "publicationTierScore"];

const notesFor = (dottedPath, app, evaluation) => {
  const notes = [];
  const itemNote = itemNoteOf(evaluation, dottedPath);
  if (itemNote) notes.push(itemNote);
  if (RESEARCH_NOTE_ROWS.includes(String(dottedPath.split(".").pop()))) {
    notes.push(...judgeNotesFor(evaluation, intlResearch(app)));
  }
  return orDash(notes);
};


// ───────── Helpers عامة ─────────

const httpError = (status, code) =>
  Object.assign(new Error(GLOBAL_ERRORS[code]?.message || code), { status, code });

const round2 = (n) => Math.round(n * 100) / 100;
const sid = (value) => String(value?._id ?? value?.id ?? value ?? "");
const personName = (person) => person?.fullName || person?.name || "";

const fileExists = (filePath) =>
  fs.promises.access(filePath).then(
    () => true,
    () => false,
  );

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

const ARABIC_MONTHS = [
  "يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو",
  "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر",
];
const formatArabicDate = (raw) => {
  const date = new Date(raw);
  return Number.isNaN(date.getTime())
    ? EMPTY
    : `${date.getDate()} ${ARABIC_MONTHS[date.getMonth()]} ${date.getFullYear()}`;
};

// يُقرأ اللوجو مرة واحدة عند تحميل الملف؛ وإذا لم يوجد تُعاد سلسلة فارغة ""
const loadLogoDataUri = () => {
  try {
    const logoPath = process.env.REPORT_LOGO_PATH || path.join(__dirname, "assets/logo.png");
    return `data:image/png;base64,${fs.readFileSync(logoPath).toString("base64")}`;
  } catch {
    return "";
  }
};
const LOGO_DATA_URI = loadLogoDataUri();

// المتصفح والخط والعرض والكاش في البنية المشتركة (utils/pdfRender.js).
const {
  loadFontCss,
  REMOTE_FONT_LINKS,
  renderPdfCached,
  PAGE_W,
  PAGE_H,
} = require("./pdfRender");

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
  .report-header {
    display: flex; flex-direction: column; align-items: center; text-align: center;
    border-bottom: 2px solid #1e293b; padding-bottom: 0.8rem; margin-bottom: 1rem; gap: 0.3rem;
  }
  .header-logo-row { display: flex; align-items: center; justify-content: center; gap: 0.6rem; }
  .university-logo { width: 46px; height: 46px; }
  .university-logo img { width: 100%; height: 100%; object-fit: contain; }
  .university-logo.placeholder {
    border: 1px dashed #9ca3af; border-radius: 50%; display: flex; align-items: center;
    justify-content: center; font-size: 9px; color: #9ca3af;
  }
  .logo-text { display: flex; flex-direction: column; align-items: flex-start; text-align: right; }
  .university-name { font-size: 1.05rem; font-weight: 800; color: #1e293b; line-height: 1.3; }
  .department-name { margin-top: 0.1rem; font-size: 0.78rem; font-weight: 700; color: #475569; }
  .report-title { margin-top: 0.35rem; font-size: 1.2rem; font-weight: 800; color: #0f172a; line-height: 1.5; }
  .report-sub { margin-top: 0.1rem; font-size: 0.85rem; font-weight: 600; color: #374151; }
  .report-date { margin-top: 0.2rem; font-size: 0.8rem; font-weight: 600; color: #475569; }

  .info-table { margin-bottom: 12px; font-size: 12.5px; }
  .info-table td { padding: 9px 10px; vertical-align: middle; line-height: 1.7; }
  .info-table td.lbl {
    width: 17%; font-weight: 700; color: #1f2937; background: #f1f4f9;
    -webkit-print-color-adjust: exact; print-color-adjust: exact;
  }
  .info-table td.val { width: 33%; font-weight: 700; }
  .info-table .ltr { direction: ltr; unicode-bidi: isolate; display: inline-block; }
  .caption { font-size: 10.5px; color: #6b7280; margin: -4px 0 8px; }

  table { width: 100%; border-collapse: collapse; table-layout: fixed; }
  th, td { border: 1px solid #333; padding: 5px 7px; vertical-align: top; text-align: right; }
  thead th {
    background: #e5e9f0; text-align: center;
    -webkit-print-color-adjust: exact; print-color-adjust: exact;
  }
  col.c1 { width: 32%; } col.c2 { width: 12%; } col.c3 { width: 12%; } col.c4 { width: 44%; }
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
  .judges-info-table { margin-top: 14px; font-size: 12px; }
  .judges-info-table td { text-align: center; vertical-align: middle; }
  .judges-info-table .ltr { direction: ltr; unicode-bidi: isolate; }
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

/* بيانات المحكّم (المطابقة لنموذج الاستمارة الرسمي): اسم/تليفون/رقم قومي/درجة/كلية */
const judgeInfoRow = (judge) => {
  if (!judge) return null;
  const name = personName(judge);
  if (!name) return null;
  return {
    name,
    phone: judge.phoneNumber || "",
    nid: judge.NID || "",
    degree: judge.scientificDegree || "",
    college: judge.college?.title || "",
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
      ${
        LOGO_DATA_URI
          ? `<div class="university-logo"><img src="${LOGO_DATA_URI}" alt="شعار جامعة قنا" /></div>`
          : `<div class="university-logo placeholder">الشعار</div>`
      }
      <div class="logo-text">
        <h3 class="university-name">جامعة قنا</h3>
        <h4 class="department-name">إدارة الدراسات العليا والبحوث</h4>
      </div>
    </div>
    <h2 class="report-title">${escapeHtml(d.reportTitle || `استمارة تقييم لنيل جائزة الجامعة ${d.prizeShort}`)}</h2>
    <h4 class="report-sub">في مجال العلوم: ${escapeHtml(d.categoryTitle)}</h4>
    <h4 class="report-sub">دورة الجائزة: ${escapeHtml(d.cycleName)}</h4>
    <h4 class="report-date">التاريخ: ${escapeHtml(d.today)}</h4>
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
        <td class="val">${escapeHtml(d.applicantCollege)}</td>
        <td class="lbl">القسم:</td>
        <td class="val">${escapeHtml(d.applicantDepartment)}</td>
      </tr>
      <tr>
        <td class="lbl">الرقم القومي:</td>
        <td class="val" colspan="3"><span class="ltr">${escapeHtml(d.applicantNID)}</span></td>
      </tr>
    </tbody>
  </table>
  ${d.isSupervisor ? `<div class="caption">الدرجات هي متوسط تقييم ${escapeHtml(d.judgesCount)} محكّم</div>` : ""}

  <table>
    ${COLGROUP}
    <thead>${HEAD_ROW}</thead>
    <tbody>${d.rows.slice(0, -2).map(renderRow).join("")}</tbody>
  </table>

  <!-- آخر صفين + الإجمالي + التوقيعات في كتلة واحدة حتى لا يبقى التوقيع وحده في صفحة -->
  <div class="last-block">
    <table class="total-table">
      ${COLGROUP}
      <tbody>
        ${d.rows.slice(-2).map(renderRow).join("")}
        ${renderTotal(d.total)}
      </tbody>
    </table>
    ${renderJudgesInfoTable(d.judgesInfo)}
    <div class="sigs">${d.signatures.map(renderSignature).join("")}</div>
  </div>
</body>
</html>`;

// ───────── الداتا ─────────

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

const buildRows = ({ layout, evaluation, maxOf, app, noScoreItems = [] }) => {
  const scoreAt = (dottedPath) => {
    if (noScoreItems.includes(dottedPath)) return null;
    const value = evaluation ? getPath(evaluation, dottedPath) : null;
    return typeof value === "number" ? value : null;
  };

  return layout.flatMap((section, index) => [
    {
      isSection: true,
      label: `${ARABIC_LETTERS[index]}- ${section.title}`,
      score: scoreAt(section.total),
      max: maxOf(section.total),
      notes: notesFor(section.total, app, evaluation),
    },
    ...section.rows.map((rowPath) => ({
      label: LABELS[rowPath.split(".").pop()] || rowPath,
      score: scoreAt(rowPath),
      max: maxOf(rowPath),
      notes: notesFor(rowPath, app, evaluation),
    })),
  ]);
};

const buildHumanRows = ({ evaluation, app }) => {
  const sa = evaluation?.scientificActivity || {};
  const num = (v) => (typeof v === "number" ? v : 0);
  const numOrNull = (v) => (typeof v === "number" ? v : null);
  const a = app.scientificActivity || {};
  const intlEval = evaluation?.internationalResearchEvaluationScore;

  // أ: النشر العلمي = مجلس (20) + دولية (35)، مقصوص عند 55
  const councilScore = numOrNull(evaluation?.councilApprovedResearchScore);
  const intlScore = numOrNull(intlEval?.total);
  const sectionA = evaluation ? Math.min((councilScore || 0) + (intlScore || 0), 55) : null;

  // ب: بنود 1-6 (كل بند مقصوص عند max الخاص به)
  let blockSum = 0;
  const blockRows = HUMAN_BLOCKS.map((block, i) => {
    const raw = block.parts.reduce((s, k) => s + num(sa[k]), 0);
    const score = evaluation ? Math.min(raw, block.max) : null;
    if (typeof score === "number") blockSum += score;

    // ملاحظات المحكّم للبند (notes map) فقط — من غير الملاحظات المحسوبة القديمة
    const notes = orDash(
      [...new Set(
        [block.key, ...block.parts]
          .map((key) => itemNoteOf(evaluation, `scientificActivity.${key}`) || itemNoteOf(evaluation, key))
          .filter(Boolean),
      )],
    );
    return { label: `${i + 1}. ${block.label}`, score, max: block.max, notes };
  });
  const sectionB = evaluation ? Math.min(blockSum, 45) : null;

  const rows = [
    { isSection: true, label: "أ- النشر العلمي (55)", score: sectionA, max: 55, notes: [] },
    {
      label: "1. أبحاث منشورة في مجلات مقيمة من المجلس الأعلى للجامعات (اخر 5 سنوات)",
      score: councilScore, max: 20,
      notes: orDash(judgeNotesFor(evaluation, app.councilApprovedResearch)),
    },
    {
      label: "2. أبحاث منشورة في مجلات دولية (اخر 5 سنوات)",
      score: intlScore, max: 35,
      notes: orDash(judgeNotesFor(evaluation, app.internationalResearchEvaluation)),
    },
    { isSection: true, label: "ب- الأنشطة العلمية والأنشطة الإدارية والمجتمعية (45)", score: sectionB, max: 45, notes: [] },
    ...blockRows,
  ];

  // الإجمالي = أ + ب من نفس الأرقام المعروضة في صفوف أ و ب (مقصوص عند 100)
  const total = sectionA !== null && sectionB !== null ? Math.min(sectionA + sectionB, 100) : null;
  return { rows, sectionA, sectionB, total };
};

/* ───────── جوائز العلوم الإنسانية (التشجيعية والتقديرية) ───────── */

// قسمة درجة النشر بين أبحاث المجلس والأبحاث الدولية:
// نستخدم درجات المحكّم لكل بحث لو موجودة، وإلا نستخدم نسبة الدرجات المقترحة.
const humanPublishingSplit = ({ app, evaluation, prizeKey }) => {
  const total =
    typeof evaluation?.councilApprovedResearchScore === "number"
      ? evaluation.councilApprovedResearchScore
      : null;
  if (total === null) return { council: null, intl: null };

  const councilIds = new Set(
    (app.councilApprovedResearch || []).map((entry) => String(entry?._id)),
  );
  const intlIds = new Set(
    (app.internationalResearchEvaluation || []).map((entry) => String(entry?._id)),
  );

  const scores = Array.isArray(evaluation?.researchScores)
    ? evaluation.researchScores
    : [];
  // درجات المحكّم لكل بحث تصلح للتقسيم فقط لما تكون درجات نشر فعلية (التقديرية)،
  // أما في التشجيعية فهي درجات نوع البحث ولا تصلح لتقسيم درجة النشر.
  let scoresArePublishing = false;
  try {
    const cfg =
      prizeKey === "Encouraging"
        ? require("./encouraging/human/scoringConfig")
        : require("./appreciation/human/scoringConfig");
    scoresArePublishing = cfg.researchDetail?.target === "publishing";
  } catch {
    scoresArePublishing = false;
  }
  if (scores.length && scoresArePublishing) {
    let council = 0;
    let intl = 0;
    for (const item of scores) {
      const id = String(item?.researchId);
      if (councilIds.has(id)) council += Number(item.researchScore) || 0;
      else if (intlIds.has(id)) intl += Number(item.researchScore) || 0;
    }
    const sum = council + intl;
    if (sum > 0) {
      return {
        council: round2((council * total) / sum),
        intl: round2((intl * total) / sum),
      };
    }
  }

  try {
    // تقسيم احتياطي من الدرجات المقترحة (محسوبة على آخر 5 سنوات فقط)
    const grades =
      prizeKey === "Encouraging"
        ? require("./encouraging/human/humanGrades")
        : require("./appreciation/human/humanGrades");
    const { scoreDetails } = grades.calculateGrades(app);
    const detail = scoreDetails.find(
      (item) => item.key === "councilApprovedResearchScore",
    );
    const council = Number(detail?.councilScore) || 0;
    const intl = Number(detail?.internationalScore) || 0;
    const sum = council + intl;
    if (sum > 0) {
      return {
        council: round2((total * council) / sum),
        intl: round2((total * intl) / sum),
      };
    }
  } catch {
    // لو الحساب فشل لأي سبب نعرض الإجمالي في صف المجلس
  }

  return { council: total, intl: 0 };
};

// التشجيعية (Z2): أ = 45، ب = 15، ج = 40
const buildEncouragingHumanRows = ({ evaluation, app }) => {
  const cfg = require("./encouraging/human/scoringConfig");
  const ev = evaluation || {};
  const sa = ev.scientificActivity || {};
  const a = app.scientificActivity || {};
  const split = humanPublishingSplit({
    app,
    evaluation: ev,
    prizeKey: "Encouraging",
  });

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

  // ملاحظات المحكّم للبند فقط — من غير الملاحظات المحسوبة القديمة
  const itemRows = cfg.activityItems.map((item, index) => ({
    label: `${index + 1}. ${
      cfg.scoreInfo?.[`scientificActivity.${item.key}`]?.label || item.key
    }`,
    score: typeof sa[item.key] === "number" ? sa[item.key] : null,
    max: item.max,
    notes: orDash([itemNoteOf(ev, `scientificActivity.${item.key}`)]),
  }));

  const rows = [
    {
      isSection: true,
      label: "أ- النشر العلمي (45)",
      score:
        typeof ev.councilApprovedResearchScore === "number"
          ? ev.councilApprovedResearchScore
          : null,
      max: cfg.limits.publishing,
      notes: [],
    },
    {
      label:
        "1. أبحاث منشورة في مجلات مقيمة من المجلس الأعلى للجامعات (آخر 5 سنوات)",
      score: split.council,
      max: null,
      notes: orDash(judgeNotesFor(ev, app.councilApprovedResearch)),
    },
    {
      label: "2. أبحاث منشورة في مجلات دولية (آخر 5 سنوات)",
      score: split.intl,
      max: null,
      notes: orDash(judgeNotesFor(ev, app.internationalResearchEvaluation)),
    },
    {
      isSection: true,
      label: "ب- التقييم العلمي للأبحاث الدولية (15)",
      score: researchEvalTotal,
      max: cfg.limits.researchEvaluation.total,
      notes: [],
    },
    {
      label:
        cfg.researchDetail?.kind === "table"
          ? "1. درجة جدول الربع لكل بحث (Q1/وحيد/متخصص = 7 — الدور داخل الجدول)"
          : "1. درجة نوع البحث (Scopus = 3، مجلس 4-7 = 2، مجلس 1-3 = 1)",
      score: typeScore,
      max: cfg.limits.researchEvaluation.researchTypeScore,
      notes: orDash([
        ...judgeNotesFor(ev, app.councilApprovedResearch),
        ...judgeNotesFor(ev, app.internationalResearchEvaluation),
      ]),
    },
    ...(cfg.limits.researchEvaluation.researchRoleScore > 0
      ? [
          {
            label: "2. دور الباحث (أول ومراسل في نفس البحث = 0.5)",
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

// التقديرية (Y2): أ = 40، ب = 35، ج = 25
const buildAppreciationHumanRows = ({ evaluation, app }) => {
  const cfg = require("./appreciation/human/scoringConfig");
  const ev = evaluation || {};
  const sa = ev.scientificActivity || {};
  const ca = ev.communityActivities || {};
  const a = app.scientificActivity || {};
  const split = humanPublishingSplit({
    app,
    evaluation: ev,
    prizeKey: "Appreciation",
  });

  // ملاحظات المحكّم للبند فقط — من غير الملاحظات المحسوبة القديمة
  const itemRows = cfg.activityItems.map((item, index) => ({
    label: `${index + 1}. ${
      cfg.scoreInfo?.[`scientificActivity.${item.key}`]?.label || item.key
    }`,
    score: typeof sa[item.key] === "number" ? sa[item.key] : null,
    max: item.max,
    notes: orDash([itemNoteOf(ev, `scientificActivity.${item.key}`)]),
  }));

  const rows = [
    {
      isSection: true,
      label: "أ- النشر العلمي (40)",
      score:
        typeof ev.councilApprovedResearchScore === "number"
          ? ev.councilApprovedResearchScore
          : null,
      max: cfg.limits.publishing,
      notes: [],
    },
    {
      label:
        "1. أبحاث منشورة في مجلات متخصصة مقيمة من المجلس الأعلى للجامعات (آخر 5 سنوات)",
      score: split.council,
      max: null,
      notes: orDash(judgeNotesFor(ev, app.councilApprovedResearch)),
    },
    {
      label: "2. أبحاث منشورة في مجلات دولية (آخر 5 سنوات)",
      score: split.intl,
      max: null,
      notes: orDash(judgeNotesFor(ev, app.internationalResearchEvaluation)),
    },
    {
      isSection: true,
      label: "ب- الأنشطة العلمية والمجتمعية (35)",
      score: typeof sa.total === "number" ? sa.total : null,
      max: cfg.limits.activity.total,
      notes: [],
    },
    ...itemRows,
    {
      isSection: true,
      label: "ج- الأنشطة الإدارية والمجتمعية (25)",
      score: typeof ca.total === "number" ? ca.total : null,
      max: cfg.limits.community.total,
      notes: [],
    },
    {
      label: "1. الأنشطة المجتمعية",
      score:
        typeof ca.communityActivitiesSub === "number"
          ? ca.communityActivitiesSub
          : null,
      max: cfg.limits.community.communityActivitiesSub,
      notes: orDash([itemNoteOf(ev, "communityActivities.communityActivitiesSub")]),
    },
    {
      label: "2. المناصب الإدارية",
      score:
        typeof ca.administrativePositions === "number"
          ? ca.administrativePositions
          : null,
      max: cfg.limits.community.administrativePositions,
      notes: orDash([itemNoteOf(ev, "communityActivities.administrativePositions")]),
    },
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


// الطلب والتقييمات بالتوازي لكل قطاع (القطاع الخاطئ يُعاد في null/[] سريعًا)
const loadFromDb = async ({ applicationId, prizeKey }) => {
  const results = await Promise.all(
    SECTORS.map(async (sector) => {
      const Application = tryModel(modelName(prizeKey, "Application", sector));
      if (!Application) return null;
      const Evaluation = tryModel(modelName(prizeKey, "Evaluation", sector));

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
      return app ? { app, sector, evals, Evaluation } : null;
    }),
  );

  const found = results.find(Boolean);
  if (!found) throw httpError(404, "APPLICATION_NOT_FOUND");
  if (!found.Evaluation) throw httpError(500, "INTERNAL_ERROR");

  const { app, sector, evals, Evaluation } = found;
  const evaluationSchema = Evaluation.schema.path("evaluation").schema;
  const maxOf = (dottedPath) => evaluationSchema.path(dottedPath)?.options?.max ?? null;
  return { app, sector, evals, maxOf };
};

const safeSegment = (value) =>
  String(value).replace(/[^\w\u0600-\u06FF-]+/g, "_").replace(/^_+|_+$/g, "");

// يحدد مَن يطلب التقرير: المشرف يرى المتوسط، والمحكّم يرى تقييمه هو فقط.
// judgesInfo = جدول بيانات المحكّمين آخر الاستمارة (صف للمحكّم نفسه، أو صف لكل محكّم للمشرف).
const resolveViewer = ({ isSupervisor, user, userId, app, active }) => {
  if (isSupervisor) {
    const seen = new Set();
    const judgesInfo = [];
    for (const entry of active) {
      const judge = entry.judgmentId;
      const id = judge ? sid(judge._id ?? judge) : "";
      if (id && seen.has(id)) continue;
      const row = judgeInfoRow(judge);
      if (!row) continue;
      if (id) seen.add(id);
      judgesInfo.push(row);
    }
    return {
      evaluation: deepAverage(active.map((e) => e.evaluation)),
      judgesCount: active.length,
      judgeName: "",
      judgesInfo,
      signatures: [{ name: personName(user), title: HEAD_SIGNATURE_TITLE }],
    };
  }

  const mine = active.find((e) => sid(e.judgmentId) === userId);
  const assigned = (app.judgmentIds || []).find((j) => sid(j) === userId);
  if (!mine && !assigned) throw httpError(403, "REPORT_GENERATE_FORBIDDEN");

  const judgeDoc = mine?.judgmentId || assigned || user;
  const judgeName = personName(mine?.judgmentId) || personName(assigned) || personName(user);
  return {
    evaluation: mine?.evaluation,
    judgesCount: 1,
    judgeName,
    judgesInfo: [judgeInfoRow(judgeDoc)].filter(Boolean),
    signatures: [{ name: judgeName, title: JUDGE_SIGNATURE_TITLE }],
  };
};

const buildEvaluationHtml = async ({ applicationId, user, prizeKey, evaluationOverride }) => {
  const userId = sid(user?._id || user?.id);
  const isSupervisor = SUPERVISOR_ROLES.includes(user?.role);
  if (!isSupervisor && user?.role !== "judge") throw httpError(403, "REPORT_GENERATE_FORBIDDEN");
  if (!mongoose.Types.ObjectId.isValid(applicationId)) throw httpError(400, "INVALID_ID");

  // الخط غير مضمّن في الداتا، فنبدأ تحميله بالتوازي مع الـqueries
  const fontCssPromise = loadFontCss();

  const { app, sector, evals, maxOf } = await loadFromDb({ applicationId, prizeKey });

  if (app.status === STATUS.DRAFT) throw httpError(403, "REPORT_GENERATE_FORBIDDEN");

  const award = app.awardId || {};
  if (app.applicantId) {
    const applicant = await mongoose.model("User").findById(app.applicantId).select("fullName email NID scientificDegree university college department").lean().catch(() => null);
    if (applicant) {
      for (const entry of app.internationalResearchEvaluation || []) {
        withApplicantFirst(entry, applicant);
      }
      for (const entry of app.councilApprovedResearch || []) {
        withApplicantFirst(entry, applicant);
      }
    }
  }
  const prize = PRIZES[award.type?.title];
  if (!prize) throw httpError(400, "PRIZE_UNSUPPORTED");
  if (prize.key !== prizeKey) throw httpError(400, "PRIZE_FORM_MISMATCH");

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
  const year = award.startDate ? new Date(award.startDate).getFullYear() : "";
  const fontCss = await fontCssPromise;

  const humanBuilder =
    sector !== "Human"
      ? null
      : prizeKey === "Superiority"
        ? buildHumanRows
        : prizeKey === "Encouraging"
          ? buildEncouragingHumanRows
          : prizeKey === "Appreciation"
            ? buildAppreciationHumanRows
            : null;
  const human = humanBuilder ? humanBuilder({ evaluation, app }) : null;
  const reportTitle =
    sector === "Human" && prizeKey === "Superiority"
      ? "استمارة تقييم لنيل جائزة الجامعة للتفوق لعام ( )"
        : sector === "Human" && prizeKey === "Encouraging"
          ? `استمارة تقييم لنيل جائزة الجامعة التشجيعية في عام (${award.year || ""}) في العلوم الإنسانية والتربوية والتجارية`
        : sector === "Human" && prizeKey === "Appreciation"
          ? `استمارة تقييم لنيل جائزة الجامعة التقديرية لعام (${award.year || ""}) في العلوم الإنسانية والتربوية والتجارية`
          : undefined;
  const rows = human
    ? human.rows
    : buildRows({
        layout: LAYOUTS[layoutKey(prizeKey, sector)],
        evaluation,
        maxOf,
        app,
        noScoreItems: sector === "Human" ? ["scientificActivity.universityActivities"] : [],
      });
    // الإجمالي من نفس أ + ب المعروضين فوق (مقصوص عند 100)؛ والغير الإنساني يأخذ finalScore المخزّن
    const totalScore = human
    ? human.total
    : (typeof evaluation?.finalScore === "number" ? evaluation.finalScore : null);
    
  const html = buildReportHtml({
    fontCss,
    prizeShort: prize.short,
    reportTitle,
    categoryTitle: sector === "Human" ? CATEGORY_BY_SECTOR[sector] : (award.category?.title || CATEGORY_BY_SECTOR[sector]),
    cycleName: award.title?.trim() || [award.type?.title, award.year || year].filter(Boolean).join(" — "),
    today: formatArabicDate(new Date()),
    applicantName: personName(applicantInfo),
    applicantCollege: applicantInfo.college ? academicTitle(applicantInfo.college) : "",
    applicantDepartment: applicantInfo.department ? academicTitle(applicantInfo.department) : "",
    applicantNID: applicantInfo.NID || "",
    referenceCode: app.referenceCode || "",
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
    meta: { app, sector, kind, slot, prizeKey, stamp },
  };
};

const createEvaluationPdfBuffer = async (params) => {
  const { html, waitForNetwork, filename, meta } = await buildEvaluationHtml(params);

  // لو الملف موجود ولم يتغيّر الطلب ولا التقييمات بعده → نعيده بدل إعادة التوليد
  const relDir = OUTPUT_DIRS[layoutKey(meta.prizeKey, meta.sector)];
  if (relDir && meta.stamp) {
    const existingPath = path.join(PROJECT_ROOT, relDir, `${meta.slot}.pdf`);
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

const saveEvaluationPdf = async ({ buffer, meta, prizeKey, createdBy }) => {
  const relDir = OUTPUT_DIRS[layoutKey(prizeKey, meta.sector)];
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

// ───────── الـ controller ─────────

const generateEvaluationReportPDF = async (req, res, prizeKey) => {
  try {
    const { applicationId } = req.params;
    if (!applicationId) {
      return res.status(400).json({ success: false, code: "APPLICATION_ID_REQUIRED", ...GLOBAL_ERRORS.APPLICATION_ID_REQUIRED });
    }

    const { buffer, filename, meta } = await createEvaluationPdfBuffer({
      applicationId,
      user: req.user,
      prizeKey,
    });

    // الحفظ (ديسك + DB) في الخلفية ولا ينتظر المستخدم
    // createdBy = الطالب: المحكّم يشوف التقارير اللى هو أنشأها فقط
    saveEvaluationPdf({
      buffer,
      meta,
      prizeKey,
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

// ───────── نقاط الدخول لكل جائزة (كل جائزة من endpoint خاص) ─────────

const generateEncouragingHumanReportPDF = (req, res) =>
  generateEvaluationReportPDF(req, res, "Encouraging");

const generateAppreciationHumanReportPDF = (req, res) =>
  generateEvaluationReportPDF(req, res, "Appreciation");

module.exports = {
  generateEvaluationReportPDF,
  generateEncouragingHumanReportPDF,
  generateAppreciationHumanReportPDF,
  createEvaluationPdfBuffer,
  buildEvaluationHtml,
  buildReportHtml,
  buildHumanRows,
  buildEncouragingHumanRows,
  buildAppreciationHumanRows,
  saveEvaluationPdf,
  PRIZES,
  OUTPUT_DIRS,
  modelName,
};