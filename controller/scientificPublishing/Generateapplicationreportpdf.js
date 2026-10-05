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

// ─────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────

const escapeHtml = (value) => {
  if (value === null || value === undefined || value === "") return "—";
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
};

const wrapLtrNumber = (value) =>
  `<span class="ltr-num">${escapeHtml(value)}</span>`;

const ARABIC_MONTHS = [
  "يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو",
  "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر",
];

const formatArabicDate = (rawDate) => {
  if (!rawDate) return "—";
  const date = new Date(rawDate);
  if (isNaN(date.getTime())) return "—";
  return `${date.getDate()} ${ARABIC_MONTHS[date.getMonth()]} ${date.getFullYear()}`;
};

// FIX #8: قراءة الـ logo مرة واحدة عند تحميل الـ module بدل كل request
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

const canAccessReport = (application, user) => {
  const role = user.role;
  if (["admin", "supervisor"].includes(role)) return true;

  // FIX #1 pattern: .equals() بدل String()
  if (application.applicantId?.equals?.(user._id)) return true;

  if (role === "judge") {
    return (application.judgmentIds || []).some((j) =>
      (j._id || j).equals(user._id),
    );
  }

  return false;
};

// ─────────────────────────────────────────────
// Data fetching
// ─────────────────────────────────────────────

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
  const acceptedPapers = topPapers.filter((p) => p.status === "approved");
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

const buildPaperCardHTML = (p, index) => {
  const statusText =
    p.status === "approved" ? "مقبول" :
    p.status === "rejected" ? "مرفوض" : "قيد المراجعة";

  const statusClass =
    p.status === "approved" ? "status-accepted" :
    p.status === "rejected" ? "status-rejected" : "status-pending";

  const classification = [];
  if (p.wosClassification?.active)
    classification.push(`WOS Quartile: ${escapeHtml(p.wosClassification.wosQuartile)}`);
  if (p.scopusClassification?.active)
    classification.push(`Scopus Quartile: ${escapeHtml(p.scopusClassification.scopusQuartile)}`);

  const publishYear = p.publishDate ? new Date(p.publishDate).getFullYear() : null;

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
      <div><strong>المؤلفون:</strong> <span class="ltr-num">${(() => {
        const names = (p.researchAuthors || [])
          .map(authorDisplayName)
          .filter(Boolean);
        return names.length ? escapeHtml(names.join(" ، ")) : "—";
      })()}</span></div>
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
      ${p.status === "rejected" && p.rejectionReason
        ? `<div class="rejection-reason"><strong>سبب الرفض:</strong> ${escapeHtml(p.rejectionReason)}</div>`
        : ""}
    </div>
  </div>`;
};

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
              ? acceptedPapers.map((p, i) => buildFinancialRowHTML(p, i)).join("")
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

// FIX #9: الـ page بتتغلق صح في الـ finally حتى لو حصل error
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

      const fallbackFileName = `تقرير_الطلب_${refCode}_${Date.now()}.pdf`;
      const fallbackPath = path.join(outputDir, fallbackFileName);
      await page.pdf({ path: fallbackPath, ...PDF_OPTIONS });
      return { fileName: fallbackFileName, filePath: fallbackPath };
    }
  } finally {
    // FIX #9: نغلق الـ page الأول ثم الـ browser
    if (page) await page.close().catch(() => {});
    await browser.close();
  }
};

// ─────────────────────────────────────────────
// DB record
// ─────────────────────────────────────────────

const deleteLocalFileSilently = (outputDir, storedFileName) => {
  if (!storedFileName) return;
  const filePath = path.join(outputDir, path.basename(storedFileName));
  try {
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch {
    // نتجاهل — الملف ممكن يكون اتمسح قبل كده
  }
};

// FIX #11: deleteMany بدل loop على الـ duplicates
const upsertReportRecord = async ({ application, storedFileName, outputDir }) => {
  const reportData = {
    applicantId: application.applicantId?._id || application.applicantId,
    applicationId: application._id,
    type: application.awardId?.type?._id || application.awardId?.type,
    awardId: application.awardId?._id || application.awardId,
    category: application.awardId?.category?._id || application.awardId?.category,
    filename: storedFileName,
  };

  const existingReports = await Report.find({ applicationId: application._id })
    .sort({ createdAt: 1 });

  if (!existingReports.length) {
    return Report.create(reportData);
  }

  const [primary, ...duplicates] = existingReports;

  const previousFilename = primary.filename;

  await primary.set(reportData).save();

  if (duplicates.length) {
    await Report.deleteMany({ _id: { $in: duplicates.map((d) => d._id) } });
  }

  // حذف الملفات القديمة بيحصل بعد نجاح الـ DB عشان ميبقاش record بيشاور على ملف اتمسح
  if (previousFilename && previousFilename !== storedFileName) {
    deleteLocalFileSilently(outputDir, previousFilename);
  }
  if (duplicates.length) {
    duplicates.forEach((d) => deleteLocalFileSilently(outputDir, d.filename));
  }

  return primary;
};

// ─────────────────────────────────────────────
// Controller
// ─────────────────────────────────────────────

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

    // فحص وجود وقراءة الملف قبل تسجيل الـ record عشان ميبقاش record بيشاور على ملف مش موجود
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
      fs.promises.unlink(tempFilePath).catch(() => {});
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