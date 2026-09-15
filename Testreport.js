/**
 * تجربة generateApplicationReportPDF بالداتا الوهمية — من غير MongoDB ومن غير Express.
 *
 * التشغيل (من جوه مجلد المشروع):
 *   node testReport.js
 *
 * ⚠️ ظبط المسارات الجايّة تحت حسب مكان الملفات عندك.
 */

const path = require("path");
const { fakeApplication } = require("./fakeApplication");

// ===== 1) مسارات ملفاتك الحقيقية (ظبطها) =====
const MODEL_PATH = "./models/scientificPublishing/Application";
const REPORT_MODEL_PATH = "./models/global/Report";
const CONTROLLER_PATH = "./controller/global/generateApplicationReportPDF";

// ===== 2) تزييف الموديلات قبل ما الكنترولر يتحمّل =====
const ApplicationModel = require(MODEL_PATH);
const ReportModel = require(REPORT_MODEL_PATH);

// findById().populate().populate().populate().lean()  ->  chain وهمي
ApplicationModel.findById = () => {
  const chain = {
    populate: () => chain,
    lean: async () => fakeApplication,
  };
  return chain;
};

ReportModel.create = async (doc) => {
  console.log("📝 [FAKE] Report.create:", doc);
  return { _id: "fake-report-id", ...doc };
};

// ===== 3) تحميل الكنترولر بعد التزييف =====
const { generateApplicationReportPDF } = require(CONTROLLER_PATH);

// ===== 4) req / res وهميين =====
const req = {
  params: { applicationId: String(fakeApplication._id) },
  query: {}, // جرّب { judgeId: "652f1a9b7c4d3e0012aa4402" } لاختيار محكّم تاني
  protocol: "http",
  get: (key) => (key === "host" ? "localhost:5000" : ""),
};

const res = {
  status(code) {
    this.statusCode = code;
    return this;
  },
  json(payload) {
    console.log("\n=== RESPONSE ===");
    console.log("status:", this.statusCode);
    console.log(JSON.stringify(payload, null, 2));
    return this;
  },
};

// ===== 5) شغّل =====
(async () => {
  console.time("⏱ generate");
  await generateApplicationReportPDF(req, res);
  console.timeEnd("⏱ generate");
  console.log("\n📂 دوّر على الـ PDF في: generated-files/scientificPublishing/");
  process.exit(0);
})();