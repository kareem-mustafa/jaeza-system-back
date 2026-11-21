"use strict";

const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const puppeteer = require("puppeteer");
const mongoose = require("mongoose");

const ScientificPublishingApplication = require("../../models/scientificPublishing/Application");
const Report = require("../../models/global/Report");
const {
  applicantPopulate,
  judgePopulate,
  researchAuthorsPopulate,
  academicTitle,
  authorDisplayName,
  withApplicantFirst,
} = require("../../utils/academicRefs");
const { safeUnlink } = require("../../utils/files");
const {
  ENTRY_STATUS,
  getEffectiveStatus,
  getEffectiveRejectionReason,
} = require("../../utils/effectiveStatus");
const { STATUS } = require("../../utils/applicationStatus");
const { GLOBAL_ERRORS } = require("../../config/formRules");

const OUTPUT_REL_DIR = "generated-files/scientificPublishing";
const OUTPUT_DIR = path.join(__dirname, "../../", OUTPUT_REL_DIR);

const EMPTY = "—";
const PRIVILEGED_ROLES = ["admin", "supervisor"];

// ───────── Helpers ─────────

const idOf = (value) => String(value?._id || value || "");

// بيعمل escape للنص، والقيمة الفاضية بتظهر "—"
const escapeHtml = (value) => {
  if (value === null || value === undefined || value === "") return EMPTY;
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
};

// الأرقام والروابط لازم تفضل LTR جوه النص العربي
const wrapLtrNumber = (value) => `<span class="ltr-num">${escapeHtml(value)}</span>`;

const ARABIC_MONTHS = [
  "يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو",
  "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر",
];

const formatArabicDate = (rawDate) => {
  if (!rawDate) return EMPTY;
  const date = new Date(rawDate);
  if (Number.isNaN(date.getTime())) return EMPTY;
  return `${date.getDate()} ${ARABIC_MONTHS[date.getMonth()]} ${date.getFullYear()}`;
};

const fileExists = (filePath) =>
  fs.promises.access(filePath).then(
    () => true,
    () => false,
  );

// اللوجو بيتقرا مرة واحدة وقت تحميل الملف؛ لو مش موجود بيرجع ""
const loadLogoDataUri = () => {
  try {
    const base64 = fs.readFileSync(path.join(__dirname, "../../utils/assets/logo.png")).toString("base64");
    return `data:image/png;base64,${base64}`;
  } catch {
    return "";
  }
};
const LOGO_DATA_URI = loadLogoDataUri();

// ───────── خط Cairo ─────────
// بيتحمّل من Google مرة واحدة ويتخزن في الذاكرة مضمّن كـ base64، فكل PDF بعدها
// بيستخدمه من غير انتظار شبكة. لو فشل التحميل بنحاول تاني بعد دقيقة.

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

// مبترميش error أبدًا: لو فشل بترجع "" والـ HTML بيرجع للـ link العادي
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

loadFontCss(); // تسخين مبكر

// ───────── الصلاحيات ─────────

// المالك دايمًا | المسودة للمالك بس | admin/supervisor أي طلب مش مسودة | المحكّم المعيّن
const canAccessReport = (application, user) => {
  const userId = idOf(user);

  if (idOf(application.applicantId) === userId) return true;
  if (application.status === STATUS.DRAFT) return false;
  if (PRIVILEGED_ROLES.includes(user.role)) return true;

  return user.role === "judge" && (application.judgmentIds || []).some((j) => idOf(j) === userId);
};

// ───────── جلب الداتا ─────────

const pickJudgeName = (judges = [], judgeId) => {
  const judge = judgeId ? judges.find((j) => idOf(j) === String(judgeId)) : judges[0];
  return judge?.fullName || judge?.name || EMPTY;
};

const fetchReportData = async (applicationId, judgeId) => {
  const application = await ScientificPublishingApplication.findById(applicationId)
    .populate({ path: "awardId", populate: [{ path: "type" }, { path: "category" }] })
    .populate(applicantPopulate("fullName NID scientificDegree university college department email phoneNumber"))
    .populate(judgePopulate("fullName name scientificDegree university college department"))
    .populate(researchAuthorsPopulate())
    .lean();

  if (!application) return null;

  const applicantInfo = application.applicantInfo || application.applicantId || {};
  const papers = application.internationalResearchEvaluation || [];

  // مقدّم الطلب يظهر أول المؤلفين في تقرير الطلب أيضًا.
  for (const paper of papers) withApplicantFirst(paper, applicantInfo);

  return {
    application,
    applicantInfo,
    papers,
    // نحتفظ بالترتيب الأصلي للبحث عشان يظهر صح في الجدول المالي
    acceptedEntries: papers
      .map((paper, index) => ({ paper, index }))
      .filter(({ paper }) => getEffectiveStatus(paper) === ENTRY_STATUS.APPROVED),
    applicantName: applicantInfo.fullName || applicantInfo.name || EMPTY,
    judgeName: pickJudgeName(application.judgmentIds, judgeId),
  };
};

// ───────── الـ HTML ─────────

const PAPER_STATUS_VIEW = {
  [ENTRY_STATUS.APPROVED]: { text: "مقبول", className: "status-accepted" },
  [ENTRY_STATUS.REJECTED]: { text: "مرفوض", className: "status-rejected" },
};
const PENDING_STATUS_VIEW = { text: "قيد المراجعة", className: "status-pending" };

const detailRow = (label, value, { breakAll = false } = {}) =>
  `<div${breakAll ? ' class="break-all"' : ""}><strong>${label}:</strong> ${wrapLtrNumber(value)}</div>`;

const buildClassification = (paper) => {
  const parts = [];
  if (paper.wosClassification?.active) {
    parts.push(`WOS Quartile: ${escapeHtml(paper.wosClassification.wosQuartile)}`);
  }
  if (paper.scopusClassification?.active) {
    parts.push(`Scopus Quartile: ${escapeHtml(paper.scopusClassification.scopusQuartile)}`);
  }
  return parts.length ? `<span class="ltr-num">${parts.join(" | ")}</span>` : "غير مصنف";
};

const buildPaperCardHTML = (paper, index) => {
  const effectiveStatus = getEffectiveStatus(paper);
  const { text: statusText, className: statusClass } = PAPER_STATUS_VIEW[effectiveStatus] ?? PENDING_STATUS_VIEW;
  const rejectionReason = getEffectiveRejectionReason(paper);

  const publishYear = paper.publishDate ? new Date(paper.publishDate).getFullYear() : null;
  const authors = (paper.researchAuthors || []).map(authorDisplayName).filter(Boolean).join(" ، ");

  return `
  <div class="paper-card">
    <div class="paper-header">
      <strong class="paper-number">البحث رقم (${index + 1})</strong>
      <div class="paper-status">
        <strong>الحالة:</strong>
        <span class="${statusClass}">${statusText}</span>
      </div>
    </div>
    <div class="paper-details">
      ${detailRow("عنوان البحث", paper.researchTitle)}
      ${detailRow("المؤلفون", authors)}
      ${detailRow("رابط البحث", paper.researchUrl, { breakAll: true })}
      <div><strong>المجلة:</strong> ${wrapLtrNumber(paper.journalTitle)} ( IF: ${wrapLtrNumber(paper.impactFactor)} )</div>
      ${paper.DOIFactor ? detailRow("DOI", paper.DOIFactor, { breakAll: true }) : ""}
      ${paper.journalRole ? detailRow("دور الباحث", paper.journalRole) : ""}
      <div>
        <strong>معلومات النشر:</strong>
        سنة النشر: ${wrapLtrNumber(publishYear)} | صفحات: من ${wrapLtrNumber(paper.pageCountFrom)} إلى ${wrapLtrNumber(paper.pageCountTo)} | تاريخ النشر: ${escapeHtml(formatArabicDate(paper.publishDate))}
      </div>
      <div><strong>التصنيف:</strong> ${buildClassification(paper)}</div>
      ${
        effectiveStatus === ENTRY_STATUS.REJECTED && rejectionReason
          ? `<div class="rejection-reason"><strong>سبب الرفض:</strong> ${escapeHtml(rejectionReason)}</div>`
          : ""
      }
    </div>
  </div>`;
};

const buildFinancialRowHTML = (paper, index) => {
  const payment = paper.financialDetails?.payment || {};
  return `
  <tr>
    <td class="col-idx">البحث (${index + 1})</td>
    <td class="amount-number">${wrapLtrNumber(payment.valueNumber)}</td>
    <td class="col-words">${escapeHtml(payment.valueWords)}</td>
    <td class="currency">${escapeHtml(payment.currency)}</td>
    <td class="col-id">${wrapLtrNumber(payment.receiptNumber)}</td>
    <td class="col-date">${escapeHtml(formatArabicDate(payment.date))}</td>
  </tr>`;
};

const REPORT_STYLES = `
  * { margin: 0; padding: 0; box-sizing: border-box; }

  @page {
    size: A4 portrait;
    margin: 28px 34px 34px 34px;
  }

  body {
    font-family: 'Cairo', 'Tahoma', sans-serif;
    direction: rtl;
    color: #1a202c;
    background: #ffffff;
    overflow-wrap: anywhere;
    word-break: break-word;
  }

  .ltr-num {
    unicode-bidi: isolate;
    direction: ltr;
    display: inline-block;
    overflow-wrap: anywhere;
    word-break: break-word;
    max-width: 100%;
  }
  .break-all .ltr-num { word-break: break-all; }

  .report-sheet { background: #fff; color: #1a202c; direction: rtl; width: 100%; }

  .report-header {
    display: flex; flex-direction: column; align-items: center; justify-content: center;
    text-align: center; border-bottom: 2px solid #1e293b;
    padding-bottom: 0.8rem; margin-bottom: 1.4rem; gap: 0.3rem;
  }
  .header-logo-row { display: flex; align-items: center; justify-content: center; gap: 0.6rem; }
  .university-logo { width: 46px; height: 46px; }
  .university-logo img { width: 100%; height: 100%; object-fit: contain; }
  .logo-text { display: flex; flex-direction: column; align-items: flex-start; text-align: right; }
  .university-name { font-size: 1.05rem; font-weight: 800; color: #1e293b; line-height: 1.3; }
  .department-name { margin-top: 0.1rem; font-size: 0.78rem; font-weight: 700; color: #475569; }
  .report-title { margin-top: 0.35rem; font-size: 1.2rem; font-weight: 800; color: #0f172a; line-height: 1.5; }
  .report-date { margin-top: 0.2rem; font-size: 0.8rem; font-weight: 600; color: #475569; }

  .report-section { margin-bottom: 1.1rem; }

  .section-heading {
    padding: 0.3rem 1rem 0.3rem 0;
    font-size: 1.02rem; font-weight: 800;
    border-right: 4px solid #1e40af;
    margin-bottom: 0.9rem; color: #0f172a;
    -webkit-print-color-adjust: exact; print-color-adjust: exact;
    page-break-after: avoid; break-after: avoid;
  }

  .report-table {
    width: 100%; border-collapse: collapse; margin-bottom: 0.8rem;
    color: #1a202c; direction: rtl; table-layout: fixed;
  }
  .report-table td, .report-table th {
    border: 1px solid #cbd5e1; padding: 0.5rem;
    text-align: right; line-height: 1.6; vertical-align: middle;
    overflow-wrap: anywhere; word-break: break-word;
    -webkit-print-color-adjust: exact; print-color-adjust: exact;
  }
  .report-table .label-cell { width: 20%; font-weight: 800; background: #fafafa; }
  .report-table .value-cell { width: 30%; }

  .paper-card {
    margin-bottom: 1rem; border: 1px solid #cbd5e1; border-radius: 6px;
    padding: 0.8rem 0.9rem; background: #fff; direction: rtl;
    page-break-inside: avoid; break-inside: avoid;
  }
  .paper-header {
    display: flex; justify-content: space-between; align-items: baseline;
    border-bottom: 1px solid #e2e8f0; padding-bottom: 0.45rem; margin-bottom: 0.55rem;
    gap: 0.5rem;
  }
  .paper-number { font-size: 0.9rem; color: #1e293b; white-space: nowrap; }
  .paper-status { font-weight: 800; white-space: nowrap; }
  .status-accepted { color: #16a34a; }
  .status-rejected { color: #dc2626; }
  .status-pending { color: #d97706; }
  .paper-details { font-size: 0.85rem; line-height: 1.7; text-align: right; }
  .paper-details div { margin-bottom: 0.22rem; }

  .rejection-reason {
    margin-top: 0.45rem; padding: 0.45rem; background: #fef2f2;
    border: 1px solid #fca5a5; border-radius: 4px; color: #b91c1c;
    -webkit-print-color-adjust: exact; print-color-adjust: exact;
  }

  .beneficiary-box {
    display: flex; justify-content: flex-start; gap: 2.5rem; align-items: center;
    border: 1px solid #cbd5e1; border-radius: 6px; padding: 0.5rem 1rem;
    background: #f8fafc; margin-bottom: 0.8rem; font-size: 0.9rem;
    -webkit-print-color-adjust: exact; print-color-adjust: exact;
  }
  .beneficiary-item { white-space: nowrap; }
  .financial-table { font-size: 0.7rem; }
  .financial-table thead { display: table-header-group; }
  .financial-table thead th {
    background: #f8fafc; color: #0f172a; font-weight: 800;
    text-align: center; font-size: 0.7rem; padding: 0.45rem 0.25rem; line-height: 1.4;
    -webkit-print-color-adjust: exact; print-color-adjust: exact;
  }
  .financial-table tbody td {
    text-align: center; font-size: 0.7rem;
    padding: 0.45rem 0.25rem; line-height: 1.5;
  }
  .financial-table tr { page-break-inside: avoid; break-inside: avoid; }
  .financial-table .col-id .ltr-num { word-break: break-all; }
  .financial-table .col-date { line-height: 1.6; }
  .financial-table .col-words { line-height: 1.6; }

  .amount-number, .currency { font-weight: 700; }
  .no-papers { padding: 0.8rem; color: #dc2626; font-weight: 700; text-align: center; }

  .last-block { page-break-inside: avoid; break-inside: avoid; }
  .report-footer {
    margin-top: 1.1rem;
    display: flex; justify-content: flex-start; padding: 0 0.5rem;
    page-break-inside: avoid; break-inside: avoid;
    page-break-before: avoid; break-before: avoid;
  }
  .signature-box { text-align: center; min-width: 210px; }
  .signature-label { font-weight: 800; margin-bottom: 1.8rem; color: #0f172a; font-size: 1rem; }
  .signature-name {
    font-weight: 700; font-size: 0.95rem;
    border-top: 1.5px solid #000; padding-top: 0.5rem; min-width: 190px;
  }
`;

// احتياطي لو تحميل الخط فشل (أبطأ لأن الصفحة بتستنى الشبكة)
const REMOTE_FONT_LINKS = `
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700&display=swap" rel="stylesheet" />`;

const buildHeaderHtml = ({ application, currentDate }) => `
    <div class="report-header">
      <div class="header-logo-row">
        <div class="university-logo">
          ${LOGO_DATA_URI ? `<img src="${LOGO_DATA_URI}" alt="شعار جامعة قنا" />` : ""}
        </div>
        <div class="logo-text">
          <h3 class="university-name">جامعة قنا</h3>
          <h4 class="department-name">إدارة الدراسات العليا والبحوث</h4>
        </div>
      </div>
      <h2 class="report-title">تقرير التدقيق والتحكيم المالي والبحثي</h2>
      ${application.awardId?.title ? `<h4 class="report-date">دورة الجائزة: ${escapeHtml(application.awardId.title)}</h4>` : ""}
      ${application.referenceCode ? `<h4 class="report-date">رقم الطلب: ${wrapLtrNumber(application.referenceCode)}</h4>` : ""}
      <h4 class="report-date">التاريخ: ${escapeHtml(currentDate)}</h4>
    </div>`;

const buildApplicantSectionHtml = ({ applicantInfo, applicantName }) => `
    <div class="report-section">
      <h3 class="section-heading">أولاً: بيانات المتقدم للجائزة</h3>
      <table class="report-table">
        <tbody>
          <tr>
            <td class="label-cell">اسم المتقدم:</td>
            <td class="value-cell">${escapeHtml(applicantName)}</td>
            <td class="label-cell">الرقم القومي:</td>
            <td class="value-cell">${wrapLtrNumber(applicantInfo.NID)}</td>
          </tr>
          <tr>
            <td class="label-cell">الجامعة:</td>
            <td class="value-cell">${escapeHtml(academicTitle(applicantInfo.university))}</td>
            <td class="label-cell">الدرجة العلمية:</td>
            <td class="value-cell">${escapeHtml(applicantInfo.scientificDegree)}</td>
          </tr>
          <tr>
            <td class="label-cell">الكلية المقيد بها:</td>
            <td class="value-cell">${escapeHtml(academicTitle(applicantInfo.college))}</td>
            <td class="label-cell">القسم العلمي:</td>
            <td class="value-cell">${escapeHtml(academicTitle(applicantInfo.department))}</td>
          </tr>
        </tbody>
      </table>
    </div>`;

const buildPapersSectionHtml = (papers) => `
    <div class="report-section">
      <h3 class="section-heading">ثانياً: أبحاث المتقدم المعتمدة وحالة قبولها</h3>
      ${
        papers.length
          ? papers.map(buildPaperCardHTML).join("")
          : `<div class="no-papers">لا توجد أبحاث مسجلة لهذا الطلب.</div>`
      }
    </div>`;

const FINANCIAL_COLUMNS = [
  { title: "البحث", width: "8%" },
  { title: "المبلغ بالأرقام", width: "15%" },
  { title: "المبلغ بالحروف", width: "28%" },
  { title: "العملة", width: "10%" },
  { title: "رقم الفاتورة", width: "20%" },
  { title: "تاريخ السداد", width: "18%" },
];

const buildFinancialSectionHtml = ({ applicantInfo, applicantName, acceptedEntries }) => `
      <div class="report-section">
        <h3 class="section-heading">ثالثاً: تفاصيل ومبالغ السداد المطلوب صرفها</h3>
        <div class="beneficiary-box">
          <span class="beneficiary-item"><strong>اسم المستفيد:</strong> ${escapeHtml(applicantName)}</span>
          <span class="beneficiary-item"><strong>الرقم القومي:</strong> ${wrapLtrNumber(applicantInfo.NID)}</span>
        </div>
        <table class="report-table financial-table">
          <colgroup>
            ${FINANCIAL_COLUMNS.map(({ width }) => `<col style="width:${width}" />`).join("")}
          </colgroup>
          <thead>
            <tr>${FINANCIAL_COLUMNS.map(({ title }) => `<th>${title}</th>`).join("")}</tr>
          </thead>
          <tbody>
            ${
              acceptedEntries.length
                ? acceptedEntries.map(({ paper, index }) => buildFinancialRowHTML(paper, index)).join("")
                : `<tr><td colspan="${FINANCIAL_COLUMNS.length}" class="no-papers">لا توجد أبحاث مقبولة للصرف المالي.</td></tr>`
            }
          </tbody>
        </table>
      </div>`;

const buildFooterHtml = (judgeName) => `
      <div class="report-footer">
        <div class="signature-box">
          <p class="signature-label">توقيع المحكّم</p>
          <p class="signature-name">${escapeHtml(judgeName)}</p>
        </div>
      </div>`;

const buildReportHtml = ({ fontCss, currentDate, ...data }) => `
<!DOCTYPE html>
<html dir="rtl" lang="ar">
<head>
  <meta charset="UTF-8" />
  ${fontCss ? `<style>${fontCss}</style>` : REMOTE_FONT_LINKS}
  <style>${REPORT_STYLES}</style>
</head>
<body>
  <div class="report-sheet">
    ${buildHeaderHtml({ application: data.application, currentDate })}
    ${buildApplicantSectionHtml(data)}
    ${buildPapersSectionHtml(data.papers)}
    <div class="last-block">
      ${buildFinancialSectionHtml(data)}
      ${buildFooterHtml(data.judgeName)}
    </div>
  </div>
</body>
</html>`;

// ───────── Puppeteer: متصفح واحد مشترك ─────────

const CHROME_PATH = [
  process.env.PUPPETEER_EXECUTABLE_PATH,
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
]
  .filter(Boolean)
  .find((p) => fs.existsSync(p)); // undefined = puppeteer يختار بنفسه (بيتنفذ مرة واحدة وقت التحميل)

const BASE_CHROME_ARGS = [
  "--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--disable-gpu",
  "--disable-extensions", "--disable-background-networking", "--font-render-hinting=none",
];

const launchBrowser = async () => {
  const headless = process.env.PUPPETEER_HEADLESS === "shell" ? "shell" : true;
  // المحاولة التانية من غير pipe ومع --no-zygote للبيئات اللي بتفشل فيها الأولى
  const attempts = [
    { headless, pipe: true, args: BASE_CHROME_ARGS },
    { headless, pipe: false, args: [...BASE_CHROME_ARGS, "--no-zygote"] },
  ];

  let lastError;
  for (const options of attempts) {
    try {
      return await puppeteer.launch({ ...options, executablePath: CHROME_PATH, timeout: 60000 });
    } catch (err) {
      lastError = err;
      console.warn(`⚠️ فشل تشغيل Chrome (pipe=${options.pipe}): ${err.message}`);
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
  const pending = browserPromise;
  browserPromise = null;
  const browser = await pending?.catch(() => null);
  await browser?.close().catch(() => {});
};

// نقفل Chrome عند إيقاف السيرفر (الـ guard عشان الـ hot reload ميسجّلش الـ hooks مرتين)
if (!process.__appReportPdfShutdownHooked) {
  process.__appReportPdfShutdownHooked = true;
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

// ───────── التحكم في التوازي ─────────

const CONCURRENCY = Math.max(
  1,
  Number.parseInt(process.env.PDF_CONCURRENCY, 10) || Math.min(4, os.cpus().length),
);
const waiting = [];
let running = 0;

// بيحدّ عدد الصفحات المفتوحة في نفس الوقت، والباقي بيستنى في الطابور
const withSlot = async (task) => {
  if (running >= CONCURRENCY) await new Promise((resolve) => waiting.push(resolve));
  else running += 1;

  try {
    return await task();
  } finally {
    // لو فيه حد مستني بنسلّمه الـ slot مباشرة من غير ما نقلّل العدّاد
    const next = waiting.shift();
    if (next) next();
    else running -= 1;
  }
};

// ───────── التحويل لـ PDF + الكاش ─────────

const PDF_OPTIONS = { format: "A4", printBackground: true, preferCSSPageSize: true };

// waitForNetwork = true بس لما الخط مش مضمّن (بنحتاج نستنى تحميله من Google)
const renderPdf = (html, waitForNetwork) =>
  withSlot(async () => {
    const browser = await getBrowser();
    const page = await browser.newPage();
    try {
      await page.setContent(html, {
        waitUntil: waitForNetwork ? "networkidle2" : "domcontentloaded",
        timeout: 60000,
      });
      await page.evaluate("document.fonts.ready");
      return Buffer.from(await page.pdf(PDF_OPTIONS));
    } finally {
      await page.close().catch(() => {});
    }
  });

// كاش LRU: نفس الـ HTML = نفس الـ PDF (أي تغيير في البيانات أو التاريخ بيغيّر المفتاح).
// بنخزّن الـ promise نفسه، فالطلبات المتزامنة على نفس التقرير بتشارك عملية render واحدة.
const CACHE_MAX = Math.max(0, Number.parseInt(process.env.PDF_CACHE_MAX, 10) || 50);
const pdfCache = new Map();

const renderPdfCached = (html, waitForNetwork) => {
  if (!CACHE_MAX) return renderPdf(html, waitForNetwork);

  const key = crypto.createHash("sha1").update(html).digest("hex");

  const hit = pdfCache.get(key);
  if (hit) {
    // نحرّكه لآخر الـ Map عشان يبقى الأحدث استخدامًا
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

// ───────── الحفظ: ملف على الديسك + سجل Report ─────────

const standardFileName = (refCode) => `${refCode}-application.pdf`;

const writePdfFile = async ({ buffer, refCode }) => {
  await fs.promises.mkdir(OUTPUT_DIR, { recursive: true });

  const write = async (fileName) => {
    const filePath = path.join(OUTPUT_DIR, fileName);
    await fs.promises.writeFile(filePath, buffer);
    return { fileName, filePath };
  };

  try {
    return await write(standardFileName(refCode));
  } catch (err) {
    // ملف مقفول (ويندوز): نحفظ باسم بديل قصير (-2، -3، ...) بدون timestamp
    if (err.code !== "EBUSY" && err.code !== "EPERM") throw err;
    for (let counter = 2; ; counter += 1) {
      const candidate = `${refCode}-application-${counter}.pdf`;
      try {
        return await write(candidate);
      } catch (inner) {
        if (inner.code !== "EBUSY" && inner.code !== "EPERM") throw inner;
      }
    }
  }
};

// سجل "generated" واحد لكل طلب (المكرر والملفات القديمة بتتمسح).
// التقرير الموقّع (fileType: "upload") مبيتلمسش.
const upsertReportRecord = async ({ application, storedFileName }) => {
  const fields = {
    awardId: application.awardId?._id || application.awardId,
    applicantId: application.applicantId?._id || application.applicantId,
    applicationId: application._id,
    type: application.awardId?.type?._id || application.awardId?.type,
    category: application.awardId?.category?._id || application.awardId?.category,
    fileType: "generated",
    filename: storedFileName,
  };

  const existing = await Report.find({
    applicationId: application._id,
    fileType: { $ne: "upload" },
  }).sort({ createdAt: 1 });

  if (!existing.length) return Report.create(fields);

  const [primary, ...duplicates] = existing;
  const previousFilename = primary.filename;

  await primary.set(fields).save();
  if (duplicates.length) {
    await Report.deleteMany({ _id: { $in: duplicates.map((d) => d._id) } });
  }

  // الحذف بعد نجاح الـ DB عشان ميبقاش record بيشاور على ملف اتمسح
  const staleFiles = [previousFilename, ...duplicates.map((d) => d.filename)].filter(
    (name) => name && name !== storedFileName,
  );
  await Promise.all(staleFiles.map((name) => safeUnlink(path.join(OUTPUT_DIR, path.basename(name)))));

  return primary;
};

const saveReportPdf = async ({ buffer, application, refCode, actor }) => {
  const standardPath = path.join(OUTPUT_DIR, standardFileName(refCode));
  const existedBefore = await fileExists(standardPath);

  const { fileName, filePath } = await writePdfFile({ buffer, refCode });

  try {
    await upsertReportRecord({ application, storedFileName: `${OUTPUT_REL_DIR}/${fileName}`, actor });
  } catch (err) {
    // لو السجل فشل نمسح الملف الجديد (إلا لو كان بيستبدل ملف قديم سليم)
    if (!(existedBefore && filePath === standardPath)) await safeUnlink(filePath);
    throw err;
  }
};

// الحفظ بيتم في الخلفية، فبنرتّبه لكل طلب عشان تحميلين سريعين ورا بعض ميعملوش سجلين
const saveQueue = new Map();

const enqueueSave = (key, task) => {
  const next = (saveQueue.get(key) ?? Promise.resolve()).catch(() => {}).then(task);
  saveQueue.set(key, next);
  next
    .finally(() => {
      if (saveQueue.get(key) === next) saveQueue.delete(key);
    })
    .catch(() => {});
  return next;
};

// ───────── Controller ─────────

const generateApplicationReportPDF = async (req, res) => {
  try {
    const { applicationId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(applicationId)) {
      return res.status(400).json({ success: false, code: "INVALID_ID", ...GLOBAL_ERRORS.INVALID_ID });
    }

    // الخط مش معتمد على الداتا، فبنحمّله بالتوازي مع الـ query
    const [reportData, fontCss] = await Promise.all([
      fetchReportData(applicationId, req.query.judgeId),
      loadFontCss(),
    ]);
    if (!reportData) {
      return res.status(404).json({ success: false, code: "APPLICATION_NOT_FOUND", ...GLOBAL_ERRORS.APPLICATION_NOT_FOUND });
    }

    const { application } = reportData;
    if (!canAccessReport(application, req.user)) {
      return res.status(403).json({ success: false, code: "REPORT_GENERATE_FORBIDDEN", ...GLOBAL_ERRORS.REPORT_GENERATE_FORBIDDEN });
    }

    const refCode = application.referenceCode || String(application._id);

    // لو الملف موجود ولم يتغيّر الطلب بعده → نعيده بدل إعادة التوليد
    const existingPath = path.join(OUTPUT_DIR, standardFileName(refCode));
    try {
      const stat = await fs.promises.stat(existingPath);
      const appStamp = new Date(application.updatedAt || 0).getTime();
      if (stat.mtimeMs >= appStamp) {
        const existing = await fs.promises.readFile(existingPath);
        res.set({
          "Content-Type": "application/pdf",
          "Content-Length": existing.length,
          "Content-Disposition": `attachment; filename="report.pdf"; filename*=UTF-8''${encodeURIComponent(standardFileName(refCode))}`,
        });
        return res.send(existing);
      }
    } catch {
      // لا يوجد ملف سابق → نولّد واحدًا
    }

    const html = buildReportHtml({ ...reportData, currentDate: formatArabicDate(new Date()), fontCss });
    const buffer = await renderPdfCached(html, !fontCss);

    // الحفظ (ديسك + DB) في الخلفية والمستخدم مش بيستناه
    enqueueSave(String(application._id), () => saveReportPdf({ buffer, application, refCode, actor: req.user })).catch(
      (err) => console.error("generateApplicationReportPDF [save]:", err?.message),
    );

    res.set({
      "Content-Type": "application/pdf",
      "Content-Length": buffer.length,
      "Content-Disposition": `attachment; filename="report.pdf"; filename*=UTF-8''${encodeURIComponent(standardFileName(refCode))}`,
    });
    return res.send(buffer);
  } catch (err) {
    console.error("generateApplicationReportPDF:", err?.message);
    if (res.headersSent) return res.end();
    return res.status(500).json({ success: false, code: "REPORT_GENERATE_FAILED", ...GLOBAL_ERRORS.REPORT_GENERATE_FAILED });
  }
};

module.exports = { generateApplicationReportPDF };