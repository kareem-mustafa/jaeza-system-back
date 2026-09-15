const fs = require("fs");
const path = require("path");
const puppeteer = require("puppeteer");

const ScientificPublishingApplication = require("../../models/scientificPublishing/Application");
const Report = require("../../models/global/Report");

const getUniqueFilePath = (dir, baseName, ext) => {
  let filePath = path.join(dir, `${baseName}${ext}`);
  let counter = 1;
  while (fs.existsSync(filePath)) {
    filePath = path.join(dir, `${baseName}_${counter}${ext}`);
    counter++;
  }
  return filePath;
};

// هروب من HTML injection + تحويل القيم الفاضية لـ "—"
const esc = (v) => {
  if (v === null || v === undefined || v === "") return "—";
  return String(v)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
};

// لفّ أي قيمة لاتينية/رقمية بعزل اتجاهي عشان متتقلبش جوه النص العربي
const num = (v) => `<span class="ltr-num">${esc(v)}</span>`;

//  أسماء الشهور بالعربي
const ARABIC_MONTHS = [
  "يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو",
  "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر",
];

//  صيغة تاريخ عربية بدون سلاشات عشان متتقلبش في RTL
// مثال الناتج: "11 فبراير 2026"
const fmtDate = (d) => {
  if (!d) return "—";
  const date = new Date(d);
  if (isNaN(date.getTime())) return "—";
  const day = date.getDate();
  const month = ARABIC_MONTHS[date.getMonth()];
  const year = date.getFullYear();
  return `${day} ${month} ${year}`;
};

const generateApplicationReportPDF = async (req, res) => {
  let browser;
  try {
    const { applicationId } = req.params;
    const { judgeId } = req.query;

    if (!applicationId) {
      return res.status(400).json({
        success: false,
        message: "معرّف الطلب (applicationId) مطلوب.",
      });
    }

    // 1) ============ جلب بيانات الطلب ============
    const application = await ScientificPublishingApplication.findById(applicationId)
      .populate("awardId", "title")
      .populate("applicantId", "fullName email")
      .populate("judgmentIds", "fullName name")
      .lean();

    if (!application) {
      return res.status(404).json({ success: false, message: "الطلب غير موجود." });
    }

    const applicantInfo = application.applicantInfo || application.applicantId || {};
    const topPapers = application.internationalResearchEvaluation || [];

    let judgeName = "—";
    if (Array.isArray(application.judgmentIds) && application.judgmentIds.length) {
      const judge = judgeId
        ? application.judgmentIds.find((j) => String(j._id) === String(judgeId))
        : application.judgmentIds[0];
      judgeName = judge?.fullName || judge?.name || "—";
    }

    const acceptedPapers = topPapers.filter((p) => p.status === "accepted");
    const applicantName =
      applicantInfo.fullNameAr || applicantInfo.fullName || applicantInfo.name || "—";

    // 2) ============ الشعار ============
    const logoPath = path.join(__dirname, "../../utils/assets/logo.png");
    let logoBase64 = "";
    if (fs.existsSync(logoPath)) {
      logoBase64 = `data:image/png;base64,${fs.readFileSync(logoPath).toString("base64")}`;
    }

    // 3) ============ مسار الملف الناتج ============
    const outputDir = path.join(__dirname, "../../generated-files/scientificPublishing");
    if (!fs.existsSync(outputDir)) fs.mkdirSync(outputDir, { recursive: true });
    const pdfPath = getUniqueFilePath(outputDir, `application-report-${Date.now()}`, ".pdf");
    const fileName = path.basename(pdfPath);

    const cairoRegularPath = path.join(__dirname, "../../fonts/Cairo-Regular.ttf");
    const cairoBoldPath = path.join(__dirname, "../../fonts/Cairo-Bold.ttf");

    //  تاريخ اليوم بنفس الصيغة العربية الموحّدة
    const currentDate = fmtDate(new Date());

    // 4) ============ بناء الـ HTML ============
    const buildPaperCardHTML = (p, index) => {
      const isAccepted = p.status === "accepted";
      const classification = [];
      if (p.isWos) classification.push(`WOS Quartile: ${esc(p.wosQuartile)}`);
      if (p.isScopus) classification.push(`Scopus Quartile: ${esc(p.scopusQuartile)}`);

      return `
      <div class="paper-card">
        <div class="paper-header">
          <strong class="paper-number">البحث رقم (${index + 1})</strong>
          <div class="paper-status">
            <strong>الحالة:</strong>
            <span class="${isAccepted ? "status-accepted" : "status-rejected"}">
              ${isAccepted ? "مقبول" : "مرفوض"}
            </span>
          </div>
        </div>
        <div class="paper-details">
          <div><strong>عنوان البحث:</strong> <span class="ltr-num">${esc(p.title)}</span></div>
          <div><strong>المؤلفون:</strong> <span class="ltr-num">${
            (p.authors || []).length ? esc((p.authors || []).join(" ، ")) : "—"
          }</span></div>
          <div class="break-all"><strong>رابط البحث:</strong> <span class="ltr-num">${esc(
            p.paperLink
          )}</span></div>
          <div><strong>المجلة:</strong> <span class="ltr-num">${esc(
            p.journal
          )}</span> ( IF: ${num(p.impactFactor)} )</div>
          <div>
            <strong>معلومات النشر:</strong>
            سنة النشر: ${num(p.publishYear)} | المجلد: ${num(p.volume)} |
            العدد: ${num(p.issue)} | صفحات: من ${num(p.pagesFrom)} إلى ${num(p.pagesTo)}
          </div>
          <div>
            <strong>التصنيف:</strong>
            ${
              classification.length
                ? `<span class="ltr-num">${classification.join(" | ")}</span>`
                : "غير مصنف"
            }
          </div>
          ${
            !isAccepted
              ? `<div class="rejection-reason"><strong>سبب الرفض:</strong> ${esc(
                  p.rejectionReason
                )}</div>`
              : ""
          }
        </div>
      </div>`;
    };

    const buildFinancialRowHTML = (p, index) => {
      const pay = p.financialDetails?.payment || {};
      return `
      <tr>
        <td class="col-idx">بحث (${index + 1})</td>
        <td class="amount-number">${num(pay.valueNumber)}</td>
        <td class="col-words">${esc(pay.valueWords)}</td>
        <td class="currency">${esc(pay.currency)}</td>
        <td>${esc(pay.name || applicantName)}</td>
        <td class="col-id">${num(applicantInfo.nationalId)}</td>
        <td class="col-id">${num(pay.receiptNumber)}</td>
        <td class="col-date">${esc(fmtDate(pay.date))}</td>
      </tr>`;
      //  ملحوظة: عمود التاريخ هنا بقى esc() عادي (مش num/ltr-num)
      // لأنه بقى نص عربي بالكامل ("11 فبراير 2026") ومحتاج يتصرف
      // كنص RTL طبيعي، مش رقم لاتيني معزول.
    };

    const createHTML = () => `
<!DOCTYPE html>
<html dir="rtl" lang="ar">
<head>
  <meta charset="UTF-8" />
  <style>
    @font-face {
      font-family: 'Cairo';
      src: url('file://${cairoRegularPath}') format('truetype');
      font-weight: 400;
    }
    @font-face {
      font-family: 'Cairo';
      src: url('file://${cairoBoldPath}') format('truetype');
      font-weight: 700 800;
    }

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
    .paper-details { font-size: 0.85rem; line-height: 1.7; text-align: right; }
    .paper-details div { margin-bottom: 0.22rem; }

    .rejection-reason {
      margin-top: 0.45rem; padding: 0.45rem; background: #fef2f2;
      border: 1px solid #fca5a5; border-radius: 4px; color: #b91c1c;
      -webkit-print-color-adjust: exact; print-color-adjust: exact;
    }

    /* ============ الجدول المالي ============ */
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

    /* ============ التوقيع ============ */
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
  </style>
</head>
<body>
  <div class="report-sheet">

    <div class="report-header">
      <div class="header-logo-row">
        <div class="university-logo">
          ${logoBase64 ? `<img src="${logoBase64}" alt="شعار جامعة قنا" />` : ""}
        </div>
        <div class="logo-text">
          <h3 class="university-name">جامعة قنا</h3>
          <h4 class="department-name">إدارة الدراسات العليا والبحوث</h4>
        </div>
      </div>
      <h2 class="report-title">تقرير التدقيق والتحكيم المالي والبحثي</h2>
      ${
        application.awardId?.title
          ? `<h4 class="report-date">دورة الجائزة: ${esc(application.awardId.title)}</h4>`
          : ""
      }
      <h4 class="report-date">التاريخ: ${esc(currentDate)}</h4>
    </div>

    <div class="report-section">
      <h3 class="section-heading">أولاً: بيانات المتقدم للجائزة</h3>
      <table class="report-table">
        <tbody>
          <tr>
            <td class="label-cell">اسم المتقدم:</td>
            <td class="value-cell">${esc(applicantName)}</td>
            <td class="label-cell">الرقم القومي:</td>
            <td class="value-cell">${num(applicantInfo.nationalId)}</td>
          </tr>
          <tr>
            <td class="label-cell">الكلية المقيد بها:</td>
            <td class="value-cell">${esc(applicantInfo.faculty)}</td>
            <td class="label-cell">القسم العلمي:</td>
            <td class="value-cell">${esc(applicantInfo.department)}</td>
          </tr>
        </tbody>
      </table>
    </div>

    <div class="report-section">
      <h3 class="section-heading">ثانياً: أبحاث المتقدم المعتمدة وحالة قبولها</h3>
      ${
        topPapers.length
          ? topPapers.map((p, i) => buildPaperCardHTML(p, i)).join("")
          : `<div class="no-papers">لا توجد أبحاث مسجلة لهذا الطلب.</div>`
      }
    </div>

    <div class="last-block">
      <div class="report-section">
        <h3 class="section-heading">ثالثاً: تفاصيل ومبالغ السداد المطلوب صرفها</h3>
        <table class="report-table financial-table">
          <colgroup>
            <col style="width:8%"  />
            <col style="width:9%"  />
            <col style="width:20%" />
            <col style="width:9%"  />
            <col style="width:15%" />
            <col style="width:14%" />
            <col style="width:13%" />
            <col style="width:12%" />
          </colgroup>
          <thead>
            <tr>
              <th>البحث</th>
              <th>بالأرقام</th>
              <th>بالحروف</th>
              <th>العملة</th>
              <th>اسم المستفيد</th>
              <th>الرقم القومي</th>
              <th>رقم الفاتورة</th>
              <th>تاريخ السداد</th>
            </tr>
          </thead>
          <tbody>
            ${
              acceptedPapers.length
                ? acceptedPapers.map((p, i) => buildFinancialRowHTML(p, i)).join("")
                : `<tr><td colspan="8" class="no-papers">لا توجد أبحاث مقبولة للصرف المالي.</td></tr>`
            }
          </tbody>
        </table>
      </div>

      <div class="report-footer">
        <div class="signature-box">
          <p class="signature-label">توقيع المحكّم</p>
          <p class="signature-name">${esc(judgeName)}</p>
        </div>
      </div>
    </div>

  </div>
</body>
</html>`;

    // 5) ============ توليد PDF ============
    browser = await puppeteer.launch({
      headless: "new",
      args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage"],
    });

    const page = await browser.newPage();
    page.setDefaultNavigationTimeout(60000);
    page.setDefaultTimeout(60000);

    await page.setContent(createHTML(), { waitUntil: "domcontentloaded", timeout: 60000 });

    await page.evaluateHandle("document.fonts.ready");
    await new Promise((r) => setTimeout(r, 250));

    await page.pdf({
      path: pdfPath,
      format: "A4",
      printBackground: true,
      preferCSSPageSize: true,
    });

    await browser.close();
    browser = null;

    // 6) ============ حفظ سجل التقرير ============
    const pdfUrl = `${req.protocol}://${req.get(
      "host"
    )}/generated-files/scientificPublishing/${fileName}`;

    await Report.create({
      applicantId: application.applicantId?._id || application.applicantId,
      type: application.type,
      awardId: application.awardId?._id || application.awardId,
      category: application.category,
      filename: fileName,
    });

    return res.status(201).json({
      success: true,
      message: "تم إنشاء التقرير بنجاح",
      file: pdfUrl,
    });
  } catch (error) {
    if (browser) await browser.close();
    console.error("خطأ في إنشاء تقرير الطلب:", error);
    return res.status(500).json({
      success: false,
      message: "حدث خطأ أثناء إنشاء التقرير",
      error: error.message,
    });
  }
};

module.exports = { generateApplicationReportPDF };