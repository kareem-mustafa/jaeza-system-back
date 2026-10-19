"use strict";

// استمارة تقييم الجوائز (Appreciation | Encouraging | Superiority) -> PDF
// الاستدعاء: generateEvaluationReportPDF(req, res, prizeKey)

const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const puppeteer = require("puppeteer");
const mongoose = require("mongoose");

const Report = require("../models/global/Report");
const { applicantPopulate, judgePopulate, academicTitle } = require("../utils/academicRefs");
const { safeUnlink } = require("../utils/files");
const { STATUS } = require("../utils/applicationStatus");

const PROJECT_ROOT = path.join(__dirname, "../");

// ───────── الإعدادات ─────────

const PRIZES = {
  "جائزة الجامعة التقديرية": { key: "Appreciation", short: "التقديرية" },
  "جائزة الجامعة التشجيعية": { key: "Encouraging", short: "التشجيعية" },
  "جائزة الجامعة للتفوق": { key: "Superiority", short: "للتفوق" },
};

const SECTORS = ["General", "Human"];

const OUTPUT_DIRS = {
  Appreciation_General: "generated-files/appreciation/general",
  Appreciation_Human: "generated-files/appreciation/human",
  Encouraging_General: "generated-files/encouraging/general",
  Encouraging_Human: "generated-files/encouraging/human",
  Superiority_General: "generated-files/superiority/general",
  Superiority_Human: "generated-files/superiority/human",
};

const JUDGE_SIGNATURE_TITLE = "توقيع المحكّم";
const HEAD_SIGNATURE_TITLE = "توقيع رئيس اللجنة";
const CATEGORY_BY_SECTOR = {
  General: "العلوم والبحث العلمى التطبيقى",
  Human: "العلوم الإنسانية والتربوية والتجارية",
};

const modelName = (prizeKey, kind, sector) => `${prizeKey}${kind}${sector}Sector`;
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
  fundedResearch: "البحوث الممولة",
  academicActivities: "الأنشطة الأكاديمية (إشراف / مؤلفات / تحكيم)",
  communityActivities: "الأنشطة المجتمعية",
  communityActivitySub: "الأنشطة المجتمعية",
  communityActivitiesSub: "الأنشطة المجتمعية",
  administrativePositions: "المناصب الإدارية",
  publishedWorks_reviewActivities_fundedResearch_bookTranslation:
    "المؤلفات والتحكيم والبحوث الممولة وترجمة الكتب",
  publishedWorks_reviewActivities_thesisSupervision:
    "المؤلفات والتحكيم والإشراف على الرسائل",
};

const sci = (...keys) => keys.map((k) => `scientificActivity.${k}`);
const ACTIVITY_8 = [
  "awardsGrantsPatents", "scientificBodyMembership", "conferenceParticipation",
  "thesisSupervision", "publishedWorks", "reviewActivities", "fundedResearch",
  "communityActivities",
];

const SCIP = {
  title: "النشر العلمي الدولي (Scopus)",
  total: "scipScore.total",
  rows: ["scipScore.hindexScore", "scipScore.citationsScore"],
};
const COUNCIL = { title: "الأبحاث المعتمدة من المجلس", total: "councilApprovedResearchScore", rows: [] };
const intl = (lastRow) => ({
  title: "التقييم العلمي للبحوث الدولية",
  total: "internationalResearchEvaluationScore.total",
  rows: [
    "internationalResearchEvaluationScore.researchRoleScore",
    `internationalResearchEvaluationScore.${lastRow}`,
  ],
});
const activity = (rows) => ({ title: "النشاط العلمي", total: "scientificActivity.total", rows });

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
  Superiority_Human: [COUNCIL, intl("publicationTierScore"), activity(sci(...ACTIVITY_8))],
};

const ARABIC_LETTERS = ["أ", "ب", "ج", "د", "هـ", "و"];

// ───────── عمود "ملاحظات" ─────────

const get = (o, p) => p.split(".").reduce((v, k) => v?.[k], o);
const cnt = (a, p) => get(a, p)?.count || 0;
const act = (a, name) => a?.[name] ?? a?.academicActivities?.[name];
const cntA = (a, name, sub) => act(a, name)?.[sub]?.count || 0;

const joinPairs = (pairs) =>
  pairs.filter(([, v]) => v > 0).map(([l, v]) => `${l}: ${v}`).join("، ");
const scopeLine = (label, pairs) => {
  const s = joinPairs(pairs);
  return s ? `${label} — ${s}` : "";
};
const orDash = (lines) => {
  const clean = lines.filter(Boolean);
  return clean.length ? clean : ["—"];
};

const TIER_LABEL = {
  isFromOneToThree: "من 1 إلى 3",
  isFromFourToSeven: "من 4 إلى 7",
  isGlobalOrInternational: "عالمي / دولي",
  isScopusDrafted: "Scopus",
  isWosDrafted: "Web of Science",
};
const SCOPE_LABEL = { international: "دولي", local: "محلي", chapter: "فصل في كتاب", review: "مراجعة" };
const isFirstOrCorr = (r) => ["باحث اول", "باحث مراسل"].includes(r?.journalRole);

const intlResearch = (app) => {
  const v = app.internationalResearchEvaluation;
  return Array.isArray(v) ? v : v?.journals || [];
};
const researchLine = (r, extra) =>
  `${r.researchTitle || "—"} — ${r.journalTitle || "—"}${extra ? ` (${extra})` : ""}`;
const quartiles = (j) => {
  const out = [];
  if (j.wosClassification?.active && j.wosClassification.wosQuartile)
    out.push(`WOS: ${j.wosClassification.wosQuartile.toUpperCase()}`);
  if (j.scopusClassification?.active && j.scopusClassification.scopusQuartile)
    out.push(`Scopus: ${j.scopusClassification.scopusQuartile.toUpperCase()}`);
  return out.join(" | ");
};

const publishedLines = (a) => {
  const c = {};
  (act(a, "publishedWorks") || []).forEach((x) => (c[x.scope] = (c[x.scope] || 0) + 1));
  const s = joinPairs(Object.entries(SCOPE_LABEL).map(([k, l]) => [l, c[k] || 0]));
  return s ? [`مؤلفات — ${s}`] : [];
};
const reviewLines = (a) => {
  const s = joinPairs([
    ["مجلات", cntA(a, "reviewActivities", "isInternational")],
    ["رسائل", cntA(a, "reviewActivities", "isThesis")],
    ["كتب", cntA(a, "reviewActivities", "isBook")],
  ]);
  return s ? [`تحكيم — ${s}`] : [];
};
const fundedLines = (a) => {
  const s = joinPairs([
    ["باحث رئيسي", cnt(a, "fundedResearch.isMain")],
    ["مشارك", cnt(a, "fundedResearch.isParticipant")],
    ["مركز/معمل", cnt(a, "fundedResearch.isCenterOrLab")],
    ["جامعة", cnt(a, "fundedResearch.isUni")],
  ]);
  return s ? [`بحوث ممولة — ${s}`] : [];
};
const thesisLines = (a) => {
  const n = cntA(a, "thesisSupervision", "isSupervised");
  return n ? [`إشراف على ${n} رسالة`] : [];
};
const communityEntries = (app, a) =>
  a?.communityActivities?.length ? a.communityActivities : app.communityActivity || [];
const communityLines = (app, a) =>
  communityEntries(app, a)
    .map((x) => {
      const titles = (Array.isArray(x?.title) ? x.title : []).filter((t) => t !== "مناصب إدارية");
      if (!titles.length) return "";
      const n = Number(x.count) || 1;
      return titles.join("، ") + (n > 1 ? ` (×${n})` : "");
    })
    .filter(Boolean);
const adminTitles = (app, a) => [
  ...(app.administrativePosition?.title || []),
  ...(a?.administrativePositions || []).flatMap((x) => x?.title || []),
];

const NOTES = {
  hindexScore: ({ app }) => [`H-index = ${app.internationalPublishing?.hIndex ?? 0}`],
  citationsScore: ({ app }) => [`عدد الاستشهادات = ${app.internationalPublishing?.citations ?? 0}`],
  councilApprovedResearchScore: ({ app }) =>
    orDash((app.councilApprovedResearch || []).map((r) => researchLine(r, TIER_LABEL[r.tier]))),
  researchRoleScore: ({ app }) => {
    const list = intlResearch(app);
    return [`باحث أول / مراسل في ${list.filter(isFirstOrCorr).length} من ${list.length} بحث`];
  },
  quartileScore: ({ app }) => orDash(intlResearch(app).map((j) => researchLine(j, quartiles(j)))),
  publicationTierScore: ({ app }) =>
    orDash(intlResearch(app).map((r) => researchLine(r, TIER_LABEL[r.tier]))),
  awardsGrantsPatents: ({ a }) =>
    orDash([
      scopeLine("عالمي", [
        ["جوائز", cnt(a, "awardsGrantsPatents.isGlobal.award")],
        ["منح", cnt(a, "awardsGrantsPatents.isGlobal.grants")],
        ["براءات", cnt(a, "awardsGrantsPatents.isGlobal.patents")],
      ]),
      scopeLine("إقليمي", [
        ["جوائز", cnt(a, "awardsGrantsPatents.isRegional.award")],
        ["منح", cnt(a, "awardsGrantsPatents.isRegional.grants")],
      ]),
      scopeLine("محلي", [["جوائز", cnt(a, "awardsGrantsPatents.isLocal.award")]]),
    ]),
  scientificBodyMembership: ({ a }) =>
    orDash([
      joinPairs([
        ["دولية", cnt(a, "scientificBodyMembership.isInternational")],
        ["متخصصة", cnt(a, "scientificBodyMembership.isSpecial")],
        ["محلية", cnt(a, "scientificBodyMembership.isLocal")],
      ]),
    ]),
  conferenceParticipation: ({ a }) =>
    orDash([
      joinPairs([
        ["مؤتمر دولي", cnt(a, "conferenceParticipation.isInternationalConference")],
        ["مؤتمر محلي", cnt(a, "conferenceParticipation.isLocalConference")],
        ["مشاركة/إدارة جلسات", cnt(a, "conferenceParticipation.isParticipatingConference")],
        ["معرض فني دولي", cnt(a, "conferenceParticipation.isInternationalArtsExhibition")],
        ["معرض فني محلي", cnt(a, "conferenceParticipation.isLocalArtsExhibition")],
      ]),
    ]),
  thesisSupervision: ({ a }) => orDash(thesisLines(a)),
  publishedWorks: ({ a }) => orDash(publishedLines(a)),
  reviewActivities: ({ a }) => orDash(reviewLines(a)),
  fundedResearch: ({ a }) => orDash(fundedLines(a)),
  academicActivities: ({ a }) => orDash([...thesisLines(a), ...publishedLines(a), ...reviewLines(a)]),
  publishedWorks_reviewActivities_fundedResearch_bookTranslation: ({ a }) => {
    const tr = a?.academicActivities?.bookTranslation?.count || 0;
    return orDash([...publishedLines(a), ...reviewLines(a), ...fundedLines(a), tr ? `ترجمة كتب: ${tr}` : ""]);
  },
  publishedWorks_reviewActivities_thesisSupervision: ({ a }) =>
    orDash([...publishedLines(a), ...reviewLines(a), ...thesisLines(a)]),
  communityActivities: ({ app, a }) => orDash(communityLines(app, a)),
  communityActivitySub: ({ app, a }) => orDash(communityLines(app, a)),
  communityActivitiesSub: ({ app, a }) => orDash(communityLines(app, a)),
  administrativePositions: ({ app, a }) => orDash(adminTitles(app, a)),
};

const notesFor = (p, app) => {
  const fn = NOTES[p.split(".").pop()];
  return fn ? fn({ app, a: app.scientificActivity || {} }) : [];
};

// ───────── الـ HTML (اللوجو والخط مضمّنين base64، بدون شبكة) ─────────

const escapeHtml = (value) => {
  if (value === null || value === undefined || value === "") return "—";
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
};

const formatNumber = (v) =>
  v === null || v === undefined || Number.isNaN(v)
    ? "—"
    : Number(v).toLocaleString("en-US", { maximumFractionDigits: 2 });

const ARABIC_MONTHS = [
  "يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو",
  "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر",
];
const formatArabicDate = (raw) => {
  const date = new Date(raw);
  return Number.isNaN(date.getTime())
    ? "—"
    : `${date.getDate()} ${ARABIC_MONTHS[date.getMonth()]} ${date.getFullYear()}`;
};

const readBase64 = (filePath) => {
  try {
    return fs.readFileSync(filePath).toString("base64");
  } catch {
    return "";
  }
};

const LOGO_B64 = readBase64(process.env.REPORT_LOGO_PATH || path.join(__dirname, "assets/logo.png"));
const LOGO_BASE64 = LOGO_B64 ? `data:image/png;base64,${LOGO_B64}` : "";

// خط Cairo بيتحمّل من Google مرة واحدة ويتخزن في الذاكرة (من غير أي ملفات)،
// وبعدها كل PDF بيستخدمه مضمّن في الـ HTML من غير انتظار شبكة. لو فشل بنحاول تاني بعد دقيقة.
const FONT_CSS_URL = "https://fonts.googleapis.com/css2?family=Cairo:wght@200..1000&display=swap";
const FONT_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
const FONT_RETRY_MS = 60000;

let fontCssPromise = null;
let fontFailedAt = 0;

const fetchFontCss = async () => {
  const opts = { headers: { "User-Agent": FONT_UA }, signal: AbortSignal.timeout(8000) };
  const css = await (await fetch(FONT_CSS_URL, opts)).text();
  const urls = [...new Set([...css.matchAll(/url\((https:[^)]+)\)/g)].map((m) => m[1]))];
  if (!urls.length) throw new Error("لا توجد ملفات خط في رد Google Fonts");

  const dataUris = new Map(
    await Promise.all(
      urls.map(async (u) => {
        const buf = Buffer.from(await (await fetch(u, opts)).arrayBuffer());
        return [u, `data:font/woff2;base64,${buf.toString("base64")}`];
      }),
    ),
  );
  return css.replace(/url\((https:[^)]+)\)/g, (_, u) => `url(${dataUris.get(u)})`);
};

// مبترجعش error أبدًا: لو فشل بترجّع "" والـ HTML بيرجع للـ link العادي
const loadFontCss = async () => {
  if (!fontCssPromise && Date.now() - fontFailedAt > FONT_RETRY_MS) {
    fontCssPromise = fetchFontCss().catch((err) => {
      console.warn(`⚠️ فشل تحميل خط Cairo: ${err.message}`);
      fontCssPromise = null;
      fontFailedAt = Date.now();
      return "";
    });
  }
  return fontCssPromise ? fontCssPromise : "";
};

loadFontCss();

// احتياطي لو تحميل الخط فشل (أبطأ لأن الصفحة بتستنى الشبكة)
const REMOTE_FONT_LINKS = `
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700&display=swap" rel="stylesheet" />`;

const docName = (n) => {
  const name = (n || "").trim();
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
  .sigs {
    display: flex; justify-content: space-around; gap: 20px; margin-top: 38px;
    page-break-inside: avoid; break-inside: avoid;
  }
  .sig { flex: 1 1 0; max-width: 30%; text-align: center; }
  .sig-title { font-weight: 800; font-size: 13px; }
  .sig-line { border-top: 1px solid #111; margin: 44px 12px 6px; }
  .sig-name { font-weight: 700; min-height: 18px; }
`;

const renderRow = (r) => `
  <tr class="${r.isSection ? "section" : ""}">
    <td>${escapeHtml(r.label)}</td>
    <td class="score">${formatNumber(r.max)}</td>
    <td class="score">${formatNumber(r.score)}</td>
    <td class="notes">${(r.notes || []).map(escapeHtml).join("<br>")}</td>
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
      ${LOGO_BASE64
        ? `<div class="university-logo"><img src="${LOGO_BASE64}" alt="شعار جامعة قنا" /></div>`
        : `<div class="university-logo placeholder">الشعار</div>`}
      <div class="logo-text">
        <h3 class="university-name">جامعة قنا</h3>
        <h4 class="department-name">إدارة الدراسات العليا والبحوث</h4>
      </div>
    </div>
    <h2 class="report-title">استمارة تقييم لنيل جائزة الجامعة ${escapeHtml(d.prizeShort)}</h2>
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

  <!-- آخر صفين + الإجمالي + التوقيعات في بلوك واحد عشان التوقيع ميبقاش لوحده في صفحة -->
  <div class="last-block">
    <table class="total-table">
      ${COLGROUP}
      <tbody>
        ${d.rows.slice(-2).map(renderRow).join("")}
        ${renderTotal(d.total)}
      </tbody>
    </table>
    <div class="sigs">${d.signatures.map(renderSignature).join("")}</div>
  </div>
</body>
</html>`;

// ───────── الداتا ─────────

const httpError = (status, message) => Object.assign(new Error(message), { status });
const round2 = (n) => Math.round(n * 100) / 100;
const sid = (v) => String(v?._id ?? v?.id ?? v ?? "");
const personName = (p) => p?.fullName || p?.name || "";

// متوسط كل القيم الرقمية (حتى المتداخلة) بين أكتر من تقييم
const deepAverage = (objs) => {
  const list = objs.filter(Boolean);
  if (!list.length) return undefined;
  const out = {};
  for (const k of new Set(list.flatMap((o) => Object.keys(o)))) {
    const vals = list.map((o) => o[k]).filter((v) => v !== undefined && v !== null);
    if (!vals.length) continue;
    if (vals.every((v) => typeof v === "number")) {
      out[k] = round2(vals.reduce((s, v) => s + v, 0) / vals.length);
    } else if (vals.every((v) => v && typeof v === "object" && !Array.isArray(v))) {
      out[k] = deepAverage(vals);
    }
  }
  return out;
};

const buildRows = ({ layout, evaluation, maxOf, app }) => {
  const score = (p) => {
    const v = evaluation ? get(evaluation, p) : null;
    return typeof v === "number" ? v : null;
  };
  return layout.flatMap((sec, i) => [
    {
      isSection: true,
      label: `${ARABIC_LETTERS[i]}- ${sec.title}`,
      score: score(sec.total),
      max: maxOf(sec.total),
      notes: notesFor(sec.total, app),
    },
    ...sec.rows.map((p) => ({
      label: LABELS[p.split(".").pop()] || p,
      score: score(p),
      max: maxOf(p),
      notes: notesFor(p, app),
    })),
  ]);
};

const APPLICATION_POPULATE = {
  path: "awardId",
  select: "title type category startDate",
  populate: [{ path: "type", select: "title" }, { path: "category", select: "title" }],
};

// الطلب والتقييمات بالتوازي لكل قطاع (القطاع الغلط بيرجّع null/[] بسرعة)
const loadFromDb = async ({ applicationId, prizeKey }) => {
  const results = await Promise.all(
    SECTORS.map(async (sector) => {
      const App = tryModel(modelName(prizeKey, "Application", sector));
      if (!App) return null;
      const Evaluation = tryModel(modelName(prizeKey, "Evaluation", sector));

      const [app, evals] = await Promise.all([
        App.findById(applicationId)
          .populate(APPLICATION_POPULATE)
          .populate(applicantPopulate("fullName name NID college department"))
          .populate(judgePopulate("fullName name"))
          .lean(),
        Evaluation
          ? Evaluation.find({ application: applicationId })
              .select("statusOfJudgment evaluation judgmentId")
              .populate("judgmentId", "fullName name")
              .lean()
          : [],
      ]);
      return app ? { app, sector, evals, Evaluation } : null;
    }),
  );

  const found = results.find(Boolean);
  if (!found) throw httpError(404, "الطلب غير موجود.");
  if (!found.Evaluation) throw httpError(500, "موديل التقييم غير مسجل");

  const { app, sector, evals, Evaluation } = found;
  const evalSchema = Evaluation.schema.path("evaluation").schema;
  const maxOf = (p) => evalSchema.path(p)?.options?.max ?? null;
  return { app, sector, evals, maxOf };
};

const safeSegment = (s) =>
  String(s).replace(/[^\w\u0600-\u06FF-]+/g, "_").replace(/^_+|_+$/g, "");

const buildEvaluationHtml = async ({ applicationId, user, prizeKey }) => {
  const role = user?.role;
  const userId = sid(user?._id || user?.id);
  const isSupervisor = ["supervisor", "admin"].includes(role);
  if (!isSupervisor && role !== "judge") throw httpError(403, "غير مسموح لك بإنشاء تقرير لهذا الطلب");
  if (!mongoose.Types.ObjectId.isValid(applicationId)) throw httpError(400, "صيغة الـ ID غير صحيحة");

  const { app, sector, evals, maxOf } = await loadFromDb({ applicationId, prizeKey });

  if (app.status === STATUS.DRAFT) throw httpError(403, "غير مسموح لك بإنشاء تقرير لهذا الطلب");

  const award = app.awardId || {};
  const prize = PRIZES[award.type?.title];
  if (!prize) throw httpError(400, "هذا النوع من الجوائز غير مدعوم في الاستمارة");
  if (prize.key !== prizeKey) throw httpError(400, "نوع الجائزة لا يطابق هذه الاستمارة");

  // المحكّم "المستبدل" بيتشال من المتوسط
  const active = evals.filter((e) => e.statusOfJudgment !== "مستبدل");

  let evaluation;
  let signatures;
  let judgesCount;
  let judgeName = "";

  if (isSupervisor) {
    evaluation = deepAverage(active.map((e) => e.evaluation));
    judgesCount = active.length;
    signatures = [{ name: personName(user), title: HEAD_SIGNATURE_TITLE }];
  } else {
    const mine = active.find((e) => sid(e.judgmentId) === userId);
    const assigned = (app.judgmentIds || []).find((j) => sid(j) === userId);
    if (!mine && !assigned) throw httpError(403, "غير مسموح لك بإنشاء تقرير لهذا الطلب");
    evaluation = mine?.evaluation;
    judgesCount = 1;
    judgeName = personName(mine?.judgmentId) || personName(assigned) || personName(user);
    signatures = [{ name: judgeName, title: JUDGE_SIGNATURE_TITLE }];
  }

  const applicantInfo = app.applicantInfo || app.applicantId || {};
  const year = award.startDate ? new Date(award.startDate).getFullYear() : "";

  const fontCss = await loadFontCss();

  const html = buildReportHtml({
    fontCss,
    prizeShort: prize.short,
    categoryTitle: award.category?.title || CATEGORY_BY_SECTOR[sector],
    cycleName: award.title?.trim() || [award.type?.title, year].filter(Boolean).join(" — "),
    today: formatArabicDate(new Date()),
    applicantName: personName(applicantInfo),
    applicantCollege: applicantInfo.college ? academicTitle(applicantInfo.college) : "",
    applicantDepartment: applicantInfo.department ? academicTitle(applicantInfo.department) : "",
    applicantNID: applicantInfo.NID || "",
    referenceCode: app.referenceCode || "",
    isSupervisor,
    judgesCount,
    rows: buildRows({ layout: LAYOUTS[`${prizeKey}_${sector}`], evaluation, maxOf, app }),
    total: {
      score: typeof evaluation?.finalScore === "number" ? evaluation.finalScore : null,
      max: maxOf("finalScore") ?? 100,
    },
    signatures,
  });

  const ref = safeSegment(app.referenceCode || app._id || applicationId);
  const kind = isSupervisor ? "supervisor" : "judge";
  const slot = isSupervisor
    ? `evaluation-${ref}-supervisor`
    : `evaluation-${ref}-judge-${safeSegment(judgeName) || safeSegment(userId)}`;

  return { html, waitForNetwork: !fontCss, filename: `${slot}.pdf`, meta: { app, sector, kind, slot } };
};

// ───────── Puppeteer ─────────

const CHROME_PATH = [
  process.env.PUPPETEER_EXECUTABLE_PATH,
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
].filter(Boolean).find((p) => fs.existsSync(p));

const launchBrowser = async () => {
  const baseArgs = [
    "--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--disable-gpu",
    "--disable-extensions", "--disable-background-networking", "--font-render-hinting=none",
  ];
  const headless = process.env.PUPPETEER_HEADLESS === "shell" ? "shell" : true;
  const attempts = [
    { headless, pipe: true, args: baseArgs },
    { headless, pipe: false, args: [...baseArgs, "--no-zygote"] },
  ];
  let lastError;
  for (const opts of attempts) {
    try {
      return await puppeteer.launch({ ...opts, executablePath: CHROME_PATH, timeout: 60000 });
    } catch (e) {
      lastError = e;
      console.warn(`⚠️ فشل تشغيل Chrome (pipe=${opts.pipe}): ${e.message}`);
    }
  }
  throw lastError;
};

let browserPromise = null;

const getBrowser = async () => {
  if (!browserPromise) {
    browserPromise = launchBrowser().then(
      (browser) => {
        browser.once("disconnected", () => {
          browserPromise = null;
        });
        return browser;
      },
      (err) => {
        browserPromise = null;
        throw err;
      },
    );
  }
  const browser = await browserPromise;
  if (browser.connected) return browser;
  browserPromise = null;
  return getBrowser();
};

const closeBrowser = async () => {
  const p = browserPromise;
  browserPromise = null;
  if (p) await (await p.catch(() => null))?.close().catch(() => {});
};

if (!process.__evaluationPdfShutdownHooked) {
  process.__evaluationPdfShutdownHooked = true;
  const onSignal = (code) => {
    const forceExit = setTimeout(() => process.exit(code), 5000);
    closeBrowser().finally(() => {
      clearTimeout(forceExit);
      process.exit(code);
    });
  };
  process.once("SIGINT", () => onSignal(130));
  process.once("SIGTERM", () => onSignal(143));
}

// تشغيل Chrome مقدمًا (عطّله بـ PDF_PREWARM=0)
if (process.env.PDF_PREWARM !== "0") getBrowser().catch(() => {});

const CONCURRENCY = Math.max(
  1,
  Number.parseInt(process.env.PDF_CONCURRENCY, 10) || Math.min(4, os.cpus().length),
);
const waiting = [];
let running = 0;

const withSlot = async (fn) => {
  if (running >= CONCURRENCY) await new Promise((resolve) => waiting.push(resolve));
  else running += 1;
  try {
    return await fn();
  } finally {
    const next = waiting.shift();
    if (next) next();
    else running -= 1;
  }
};

const PAGE_W = 726;
const PAGE_H = 1061;
const MIN_ZOOM = 0.75;

const countPages = (buf) => (buf.toString("latin1").match(/\/Type\s*\/Page(?!s)/g) || []).length;

// بيحاول يضغط الاستمارة في صفحة واحدة (زووم لحد MIN_ZOOM) وإلا بيسيبها صفحتين
const renderPdf = (html, waitForNetwork) =>
  withSlot(async () => {
    const browser = await getBrowser();
    const page = await browser.newPage();
    try {
      await page.setViewport({ width: PAGE_W, height: PAGE_H });
      // الخط واللوجو مضمّنين، فمفيش شبكة نستناها (إلا لو الخط مقدرناش نحمّله)
      await page.setContent(html, {
        waitUntil: waitForNetwork ? "networkidle2" : "load",
        timeout: 60000,
      });
      await page.evaluate("document.fonts.ready");

      const toPdf = async (zoom) => {
        await page.evaluate((z) => { document.body.style.zoom = String(z); }, zoom);
        return Buffer.from(await page.pdf({ printBackground: true, preferCSSPageSize: true }));
      };

      const height = await page.evaluate(() => document.documentElement.scrollHeight);
      if (height <= PAGE_H) return await toPdf(1);

      const zoom = Math.floor((PAGE_H / height) * 0.98 * 100) / 100;
      if (zoom < MIN_ZOOM) return await toPdf(1);

      const fitted = await toPdf(zoom);
      if (countPages(fitted) <= 1) return fitted;

      const smallest = await toPdf(MIN_ZOOM);
      return countPages(smallest) <= 1 ? smallest : await toPdf(1);
    } finally {
      await page.close().catch(() => {});
    }
  });

// كاش LRU: نفس الـ HTML = نفس الـ PDF (أي تغيير في البيانات أو التاريخ بيغيّر المفتاح)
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

const createEvaluationPdfBuffer = async (params) => {
  const { html, waitForNetwork, filename, meta } = await buildEvaluationHtml(params);
  return { buffer: await renderPdfCached(html, waitForNetwork), filename, meta };
};

// ───────── الحفظ: ملف على الديسك + سجل Report ─────────

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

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
    // ملف مقفول (ويندوز): نحفظ باسم بديل
    if (err.code !== "EBUSY" && err.code !== "EPERM") throw err;
    return write(`${slot}_${Date.now()}.pdf`);
  }
};

// بيحدّث سجل الـ slot الموجود (ويمسح المكرر وملفاته القديمة) أو بينشئ جديد
const upsertReportRecord = async ({ application, storedFileName, slot, outputDir }) => {
  const reportData = {
    awardId: application.awardId?._id || application.awardId,
    applicantId: application.applicantId?._id || application.applicantId,
    applicationId: application._id,
    type: application.awardId?.type?._id || application.awardId?.type,
    category: application.awardId?.category?._id || application.awardId?.category,
    fileType: "generated",
    filename: storedFileName,
  };

  const slotPattern = new RegExp(`(^|/)${escapeRegex(slot)}(_\\d+)?\\.pdf$`);
  const existing = await Report.find({
    applicationId: application._id,
    fileType: { $ne: "upload" },
    filename: slotPattern,
  }).sort({ createdAt: 1 });

  if (!existing.length) return Report.create(reportData);

  const [primary, ...duplicates] = existing;
  const previousFilename = primary.filename;
  await primary.set(reportData).save();

  if (duplicates.length) {
    await Report.deleteMany({ _id: { $in: duplicates.map((d) => d._id) } });
  }

  const stale = [previousFilename, ...duplicates.map((d) => d.filename)].filter(
    (f) => f && f !== storedFileName,
  );
  await Promise.all(stale.map((f) => safeUnlink(path.join(outputDir, path.basename(f)))));

  return primary;
};

const saveEvaluationPdf = async ({ buffer, meta, prizeKey }) => {
  const relDir = OUTPUT_DIRS[`${prizeKey}_${meta.sector}`];
  if (!relDir) throw httpError(500, "مسار حفظ التقرير غير معرّف لهذه الجائزة/القطاع");

  const outputDir = path.join(PROJECT_ROOT, relDir);
  const standardPath = path.join(outputDir, `${meta.slot}.pdf`);
  const existedBefore = fs.existsSync(standardPath);

  const { fileName, filePath } = await writePdfFile({ buffer, outputDir, slot: meta.slot });

  try {
    await upsertReportRecord({
      application: meta.app,
      storedFileName: `${relDir}/${fileName}`,
      slot: meta.slot,
      outputDir,
    });
  } catch (err) {
    // لو السجل فشل نمسح الملف الجديد (إلا لو كان بيستبدل ملف قديم سليم)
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
      return res.status(400).json({ success: false, message: "معرّف الطلب (applicationId) مطلوب." });
    }

    const { buffer, filename, meta } = await createEvaluationPdfBuffer({
      applicationId,
      user: req.user,
      prizeKey,
    });

    // الحفظ في الخلفية، المستخدم مش بيستناه
    saveEvaluationPdf({ buffer, meta, prizeKey }).catch((err) =>
      console.error("فشل حفظ استمارة التقييم:", err?.message),
    );

    res.set({
      "Content-Type": "application/pdf",
      "Content-Length": buffer.length,
      "Content-Disposition": `attachment; filename="report.pdf"; filename*=UTF-8''${encodeURIComponent(filename)}`,
    });
    return res.send(buffer);
  } catch (error) {
    if (error.status) {
      return res.status(error.status).json({ success: false, message: error.message });
    }
    console.error("خطأ في إنشاء استمارة التقييم:", error?.message);
    return res.status(500).json({ success: false, message: "حدث خطأ أثناء إنشاء التقرير" });
  }
};

module.exports = {
  generateEvaluationReportPDF,
  createEvaluationPdfBuffer,
  buildEvaluationHtml,
  saveEvaluationPdf,
  PRIZES,
  OUTPUT_DIRS,
  modelName,
};