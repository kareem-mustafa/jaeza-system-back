"use strict";

const fs = require("fs");
const path = require("path");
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
} = require("../../utils/academicRefs");
const { safeUnlink } = require("../../utils/files");
const {
  ENTRY_STATUS,
  getEffectiveStatus,
  getEffectiveRejectionReason,
} = require("../../utils/effectiveStatus");
const { STATUS } = require("../../utils/applicationStatus");

// ─────────────────────────────────────────────
// Helpers: تنسيق القيم
// ─────────────────────────────────────────────

/* تهريب HTML (والقيمة الفاضية بتظهر "—") */
const escapeHtml = (value) => {
  if (value === null || value === undefined || value === "") return "—";
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
};

/* رقم/نص لازم يتعرض يسار-لليمين جوه النص العربي */
const wrapLtrNumber = (value) =>
  `<span class="ltr-num">${escapeHtml(value)}</span>`;

const ARABIC_MONTHS = [
  "يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو",
  "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر",
];

/* تاريخ بالشكل العربي: 5 مارس 2026 */
const formatArabicDate = (rawDate) => {
  if (!rawDate) return "—";
  const date = new Date(rawDate);
  if (isNaN(date.getTime())) return "—";
  return `${date.getDate()} ${ARABIC_MONTHS[date.getMonth()]} ${date.getFullYear()}`;
};

// قراءة الـ logo مرة واحدة عند تحميل الـ module بدل كل request
const readLogoBase64 = (() => {
  const logoPath = path.join(__dirname, "../../utils/assets/logo.png");
  try {
    if (fs.existsSync(logoPath)) {
      const data = `data:image/png;base64,${fs.readFileSync(logoPath).toString("base64")}`;
      return () => data;
    }
  } catch {
    // الـ logo مش موجود أو مش قادر يتقرأ — نرجع string فاضي
  }
  return () => "";
})();

const LOGO_BASE64 = readLogoBase64();

// ─────────────────────────────────────────────
// Helpers: الصلاحيات
// ─────────────────────────────────────────────

/* id كنص سواء القيمة ObjectId أو object متعمله populate */
const idOf = (value) => String(value?._id || value || "");

/*
 * مين يقدر يطلّع التقرير؟
 *  - المالك دايماً
 *  - المسودة محدش غيره (زي قواعد عرض الطلب)
 *  - admin / supervisor أي طلب مش مسودة
 *  - المحكّم المعيّن على الطلب
 * (الطلب هنا lean + populate، فـ applicantId ممكن يبقى object مش ObjectId)
 */
const canAccessReport = (application, user) => {
  const userId = String(user._id || user.id);

  if (idOf(application.applicantId) === userId) return true;
  if (application.status === STATUS.DRAFT) return false;
  if (["admin", "supervisor"].includes(user.role)) return true;

  if (user.role === "judge") {
    return (application.judgmentIds || []).some((j) => idOf(j) === userId);
  }

  return false;
};

// ─────────────────────────────────────────────
// Data fetching
// ─────────────────────────────────────────────

/* بيجيب الطلب بكل بياناته ويطلّع الأبحاث المقبولة واسم المتقدم والمحكّم */
const fetchReportData = async (applicationId, judgeId) => {
  const application = await ScientificPublishingApplication.findById(applicationId)
    .populate({ path: "awardId", populate: [{ path: "type" }, { path: "category" }] })
    .populate(applicantPopulate("fullName NID scientificDegree university college department email phoneNumber"))
    .populate(judgePopulate("fullName name scientificDegree university college department"))
    .populate(researchAuthorsPopulate())
    .lean();

  if (!application) return null;

  const applicantInfo = application.applicantInfo || application.applicantId || {};
  const topPapers = application.internationalResearchEvaluation || [];
  const acceptedPapers = topPapers.filter(
    (p) => getEffectiveStatus(p) === ENTRY_STATUS.APPROVED,
  );
  const applicantName = applicantInfo.fullName || applicantInfo.name || "—";

  let judgeName = "—";
  if (Array.isArray(application.judgmentIds) && application.judgmentIds.length) {
    const judge = judgeId
      ? application.judgmentIds.find((j) => String(j._id) === String(judgeId))
      : application.judgmentIds[0];
    judgeName = judge?.fullName || judge?.name || "—";
  }

  return { application, applicantInfo, topPapers, acceptedPapers, applicantName, judgeName };
};

// ─────────────────────────────────────────────
// HTML builders
// ─────────────────────────────────────────────

/* كارت بحث واحد: بياناته وحالته (الفعلية) وسبب الرفض لو مرفوض */
const buildPaperCardHTML = (p, index) => {
  const effectiveStatus = getEffectiveStatus(p);
  const rejectionReason = getEffectiveRejectionReason(p);

  const statusText =
    effectiveStatus === ENTRY_STATUS.APPROVED
      ? "مقبول"
      : effectiveStatus === ENTRY_STATUS.REJECTED
        ? "مرفوض"
        : "قيد المراجعة";

  const statusClass =
    effectiveStatus === ENTRY_STATUS.APPROVED
      ? "status-accepted"
      : effectiveStatus === ENTRY_STATUS.REJECTED
        ? "status-rejected"
        : "status-pending";

  const classification = [];
  if (p.wosClassification?.active)
    classification.push(`WOS Quartile: ${escapeHtml(p.wosClassification.wosQuartile)}`);
  if (p.scopusClassification?.active)
    classification.push(`Scopus Quartile: ${escapeHtml(p.scopusClassification.scopusQuartile)}`);

  const publishYear = p.publishDate ? new Date(p.publishDate).getFullYear() : null;

  const authorNames = (p.researchAuthors || [])
    .map(authorDisplayName)
    .filter(Boolean);
  const authorsHtml = authorNames.length
    ? escapeHtml(authorNames.join(" ، "))
    : "—";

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
      <div><strong>عنوان البحث:</strong> <span class="ltr-num">${escapeHtml(p.researchTitle)}</span></div>
      <div><strong>المؤلفون:</strong> <span class="ltr-num">${authorsHtml}</span></div>
      <div class="break-all"><strong>رابط البحث:</strong> <span class="ltr-num">${escapeHtml(p.researchUrl)}</span></div>
      <div><strong>المجلة:</strong> <span class="ltr-num">${escapeHtml(p.journalTitle)}</span> ( IF: ${wrapLtrNumber(p.impactFactor)} )</div>
      ${p.DOIFactor ? `<div class="break-all"><strong>DOI:</strong> <span class="ltr-num">${escapeHtml(p.DOIFactor)}</span></div>` : ""}
      ${p.journalRole ? `<div><strong>دور الباحث:</strong> <span class="ltr-num">${escapeHtml(p.journalRole)}</span></div>` : ""}
      <div>
        <strong>معلومات النشر:</strong>
        سنة النشر: ${wrapLtrNumber(publishYear)} | صفحات: من ${wrapLtrNumber(p.pageCountFrom)} إلى ${wrapLtrNumber(p.pageCountTo)} | تاريخ النشر: ${escapeHtml(formatArabicDate(p.publishDate))}
      </div>
      <div>
        <strong>التصنيف:</strong>
        ${classification.length ? `<span class="ltr-num">${classification.join(" | ")}</span>` : "غير مصنف"}
      </div>
      ${
        effectiveStatus === ENTRY_STATUS.REJECTED && rejectionReason
          ? `<div class="rejection-reason"><strong>سبب الرفض:</strong> ${escapeHtml(rejectionReason)}</div>`
          : ""
      }
    </div>
  </div>`;
};

/* صف مالي لبحث مقبول (الرقم هو رقم البحث الأصلي في الطلب) */
const buildFinancialRowHTML = (p, index) => {
  const pay = p.financialDetails?.payment || {};
  return `
  <tr>
    <td class="col-idx">البحث (${index + 1})</td>
    <td class="amount-number">${wrapLtrNumber(pay.valueNumber)}</td>
    <td class="col-words">${escapeHtml(pay.valueWords)}</td>
    <td class="currency">${escapeHtml(pay.currency)}</td>
    <td class="col-id">${wrapLtrNumber(pay.receiptNumber)}</td>
    <td class="col-date">${escapeHtml(formatArabicDate(pay.date))}</td>
  </tr>`;
};

/* تنسيق الصفحة (CSS) */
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

/* صفحة التقرير كاملة: الهيدر، بيانات المتقدم، الأبحاث، الشق المالي، التوقيع */
const buildReportHtml = ({
  application,
  applicantInfo,
  applicantName,
  topPapers,
  acceptedPapers,
  judgeName,
  currentDate,
}) => `
<!DOCTYPE html>
<html dir="rtl" lang="ar">
<head>
  <meta charset="UTF-8" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700&display=swap" rel="stylesheet" />
  <style>${REPORT_STYLES}</style>
</head>
<body>
  <div class="report-sheet">
    <div class="report-header">
      <div class="header-logo-row">
        <div class="university-logo">
          ${LOGO_BASE64 ? `<img src="${LOGO_BASE64}" alt="شعار جامعة قنا" />` : ""}
        </div>
        <div class="logo-text">
          <h3 class="university-name">جامعة قنا</h3>
          <h4 class="department-name">إدارة الدراسات العليا والبحوث</h4>
        </div>
      </div>
      <h2 class="report-title">تقرير التدقيق والتحكيم المالي والبحثي</h2>
      ${application.awardId?.title
        ? `<h4 class="report-date">دورة الجائزة: ${escapeHtml(application.awardId.title)}</h4>`
        : ""}
      ${application.referenceCode
        ? `<h4 class="report-date">رقم الطلب: ${wrapLtrNumber(application.referenceCode)}</h4>`
        : ""}
      <h4 class="report-date">التاريخ: ${escapeHtml(currentDate)}</h4>
    </div>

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
            <td class="value-cell">${escapeHtml(applicantInfo.scientificDegree ?? "—")}</td>
          </tr>
          <tr>
            <td class="label-cell">الكلية المقيد بها:</td>
            <td class="value-cell">${escapeHtml(academicTitle(applicantInfo.college))}</td>
            <td class="label-cell">القسم العلمي:</td>
            <td class="value-cell">${escapeHtml(academicTitle(applicantInfo.department))}</td>
          </tr>
        </tbody>
      </table>
    </div>

    <div class="report-section">
      <h3 class="section-heading">ثانياً: أبحاث المتقدم المعتمدة وحالة قبولها</h3>
      ${topPapers.length
        ? topPapers.map((p, i) => buildPaperCardHTML(p, i)).join("")
        : `<div class="no-papers">لا توجد أبحاث مسجلة لهذا الطلب.</div>`}
    </div>

    <div class="last-block">
      <div class="report-section">
        <h3 class="section-heading">ثالثاً: تفاصيل ومبالغ السداد المطلوب صرفها</h3>
        <div class="beneficiary-box">
          <span class="beneficiary-item"><strong>اسم المستفيد:</strong> ${escapeHtml(applicantName)}</span>
          <span class="beneficiary-item"><strong>الرقم القومي:</strong> ${wrapLtrNumber(applicantInfo.NID)}</span>
        </div>
        <table class="report-table financial-table">
          <colgroup>
            <col style="width:8%"  />
            <col style="width:15%" />
            <col style="width:28%" />
            <col style="width:10%" />
            <col style="width:20%" />
            <col style="width:18%" />
          </colgroup>
          <thead>
            <tr>
              <th>البحث</th>
              <th>المبلغ بالأرقام</th>
              <th>المبلغ بالحروف</th>
              <th>العملة</th>
              <th>رقم الفاتورة</th>
              <th>تاريخ السداد</th>
            </tr>
          </thead>
          <tbody>
            ${acceptedPapers.length
              ? acceptedPapers
                  .map((p) => buildFinancialRowHTML(p, topPapers.indexOf(p)))
                  .join("")
              : `<tr><td colspan="6" class="no-papers">لا توجد أبحاث مقبولة للصرف المالي.</td></tr>`}
          </tbody>
        </table>
      </div>

      <div class="report-footer">
        <div class="signature-box">
          <p class="signature-label">توقيع المحكّم</p>
          <p class="signature-name">${escapeHtml(judgeName)}</p>
        </div>
      </div>
    </div>
  </div>
</body>
</html>`;

// ─────────────────────────────────────────────
// PDF rendering
// ─────────────────────────────────────────────

const PDF_OPTIONS = { format: "A4", printBackground: true, preferCSSPageSize: true };

/* بيحوّل الـ HTML لـ PDF ويحفظه. الـ page والـ browser بيتقفلوا في الـ finally */
const renderPdf = async ({ html, outputDir, refCode }) => {
  const standardFileName = `تقرير_الطلب_${refCode}.pdf`;
  const standardPath = path.join(outputDir, standardFileName);

  const browser = await puppeteer.launch({
    headless: "new",
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage"],
  });

  let page;
  try {
    page = await browser.newPage();
    page.setDefaultNavigationTimeout(60000);
    page.setDefaultTimeout(60000);

    await page.setContent(html, { waitUntil: "networkidle2", timeout: 60000 });
    await page.evaluateHandle("document.fonts.ready");
    await new Promise((resolve) => setTimeout(resolve, 500));

    try {
      await page.pdf({ path: standardPath, ...PDF_OPTIONS });
      return { fileName: standardFileName, filePath: standardPath };
    } catch (writeErr) {
      if (writeErr.code !== "EBUSY" && writeErr.code !== "EPERM") throw writeErr;

      // لو الملف مفتوح/مقفول: نحفظ باسم بديل
      const fallbackFileName = `تقرير_الطلب_${refCode}_${Date.now()}.pdf`;
      const fallbackPath = path.join(outputDir, fallbackFileName);
      await page.pdf({ path: fallbackPath, ...PDF_OPTIONS });
      return { fileName: fallbackFileName, filePath: fallbackPath };
    }
  } finally {
    if (page) await page.close().catch(() => {});
    await browser.close();
  }
};

// ─────────────────────────────────────────────
// DB record
// ─────────────────────────────────────────────

/* مسح ملف محلي بهدوء (الـsafeUnlink بيعتني بأخطاء المسح وملفات مش موجودة) */

/*
 * تسجيل التقرير في الداتابيز: سجل واحد "generated" لكل طلب.
 * لو فيه سجل قديم بيتحدّث، والمكرر والملفات القديمة بتتمسح بعد نجاح الحفظ.
 * التقرير الموقّع (fileType: upload) سجل مستقل ومبيتمسحش.
 */
const upsertReportRecord = async ({ application, storedFileName, outputDir }) => {
  const reportData = {
    applicantId: application.applicantId?._id || application.applicantId,
    applicationId: application._id,
    type: application.awardId?.type?._id || application.awardId?.type,
    fileType: "generated",
    awardId: application.awardId?._id || application.awardId,
    category: application.awardId?.category?._id || application.awardId?.category,
    filename: storedFileName,
  };

  const existingReports = await Report.find({
    applicationId: application._id,
    fileType: { $ne: "upload" },
  }).sort({ createdAt: 1 });

  if (!existingReports.length) {
    return Report.create(reportData);
  }

  const [primary, ...duplicates] = existingReports;
  const previousFilename = primary.filename;

  await primary.set(reportData).save();

  if (duplicates.length) {
    await Report.deleteMany({ _id: { $in: duplicates.map((d) => d._id) } });
  }

  // حذف الملفات القديمة بعد نجاح الـ DB عشان ميبقاش record بيشاور على ملف اتمسح
  if (previousFilename && previousFilename !== storedFileName) {
    await safeUnlink(path.join(outputDir, path.basename(previousFilename)));
  }
  for (const duplicate of duplicates) {
    await safeUnlink(path.join(outputDir, path.basename(duplicate.filename)));
  }

  return primary;
};

// ─────────────────────────────────────────────
// Controller
// ─────────────────────────────────────────────

/*
 * توليد تقرير PDF للطلب وتنزيله:
 * فحص الـ id → جلب الطلب → فحص الصلاحية → بناء الـ HTML → PDF → تسجيل الـ record → إرسال الملف.
 */
const generateApplicationReportPDF = async (req, res) => {
  let tempFilePath = null;
  let recordCreated = false;

  try {
    const { applicationId } = req.params;
    const { judgeId } = req.query;

    if (!applicationId) {
      return res.status(400).json({
        success: false,
        message: "معرّف الطلب (applicationId) مطلوب.",
      });
    }
    if (!mongoose.Types.ObjectId.isValid(applicationId)) {
      return res.status(400).json({
        success: false,
        message: "صيغة الـ ID غير صحيحة",
      });
    }

    const reportData = await fetchReportData(applicationId, judgeId);
    if (!reportData) {
      return res.status(404).json({ success: false, message: "الطلب غير موجود." });
    }

    const { application, applicantInfo, topPapers, acceptedPapers, applicantName, judgeName } =
      reportData;

    if (!canAccessReport(application, req.user)) {
      return res.status(403).json({
        success: false,
        message: "غير مسموح لك بإنشاء تقرير لهذا الطلب",
      });
    }

    const refCode = application.referenceCode || String(application._id);
    const outputDir = path.join(__dirname, "../../generated-files/scientificPublishing");
    if (!fs.existsSync(outputDir)) fs.mkdirSync(outputDir, { recursive: true });

    const html = buildReportHtml({
      application,
      applicantInfo,
      applicantName,
      topPapers,
      acceptedPapers,
      judgeName,
      currentDate: formatArabicDate(new Date()),
    });

    const { fileName: outputName, filePath } = await renderPdf({ html, outputDir, refCode });
    tempFilePath = filePath;

    // نتأكد إن الملف موجود قبل تسجيل الـ record
    if (!fs.existsSync(filePath)) {
      return res.status(500).json({
        success: false,
        message: "حدث خطأ أثناء إنشاء ملف التقرير",
      });
    }
    const stat = fs.statSync(filePath);

    const storedFileName = `generated-files/scientificPublishing/${outputName}`;
    await upsertReportRecord({ application, storedFileName, outputDir });
    recordCreated = true;

    const downloadFileName = `application-${refCode}.pdf`;
    const encodedFileName = encodeURIComponent(downloadFileName);

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Length", stat.size);
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="report.pdf"; filename*=UTF-8''${encodedFileName}`,
    );

    const readStream = fs.createReadStream(filePath);

    readStream.on("error", (streamErr) => {
      console.error("خطأ أثناء قراءة ملف الـ PDF:", streamErr);
      if (!res.headersSent) {
        res.status(500).json({
          success: false,
          message: "حدث خطأ أثناء إرسال ملف التقرير",
        });
      } else {
        res.end();
      }
    });

    // الملف محفوظ كتقرير رسمي (الـ record بيشاور عليه) — مش بيتحذف بعد الإرسال
    readStream.pipe(res);
  } catch (error) {
    console.error("خطأ في إنشاء تقرير الطلب:", error);

    // لو فشل قبل تسجيل الـ record — الملف orphan ويتمسح
    if (tempFilePath && !recordCreated) {
      await safeUnlink(tempFilePath);
    }

    if (!res.headersSent) {
      return res.status(500).json({
        success: false,
        message: "حدث خطأ أثناء إنشاء التقرير",
        error: error.message,
      });
    }
    res.end();
  }
};

module.exports = { generateApplicationReportPDF };