//التقرير المخرج من النظام
const { Schema, model, Types } = require("mongoose");
const path = require("path");
const fs = require("fs");

const PROJECT_ROOT = path.join(__dirname, "../../");
const REPORT_DIR = path.join(PROJECT_ROOT, "generated-files", "scientificPublishing");

const APPLICATION_MODELS = [
  require("../scientificPublishing/Application"),
  require("../encouraging/ApplicationGeneralSector"),
  require("../encouraging/ApplicationHumanSector"),
  require("../appreciation/ApplicationGeneralSector"),
  require("../appreciation/ApplicationHumanSector"),
  require("../superiority/ApplicationGeneralSector"),
  require("../superiority/ApplicationHumanSector"),
];

const reportSchema = new Schema(
  {
    applicantId: { type: Types.ObjectId, ref: "User" },
    applicationId: { type: Types.ObjectId, ref: "ScientificPublishingApplication" },
    type: { type: Types.ObjectId, ref: "Prize", required: true },
    awardId: { type: Types.ObjectId, ref: "Award" },
    category: { type: Types.ObjectId, ref: "Category" },
    filename: { type: String },
  },
  { timestamps: true },
);

reportSchema.index({ applicationId: 1 }, { unique: true, sparse: true });

/* ------------------------------ helpers ------------------------------ */
const normalizeReportPath = (filename) => String(filename).replace(/\\/g, "/");

const escapeRegExp = (str) => str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const reportDiskPath = (filename) => {
  const normalized = normalizeReportPath(filename);
  if (/^generated-files[/\\]/.test(normalized)) {
    return path.join(PROJECT_ROOT, ...normalized.split("/"));
  }
  return path.join(REPORT_DIR, filename);
};

const findApplication = async (applicationId) => {
  for (const Model of APPLICATION_MODELS) {
    const app = await Model.findById(applicationId);
    if (app) return app;
  }
  return null;
};

const checkReportAccess = async (report, user) => {
  const application = await findApplication(report.applicationId);
  if (!application) return false;

  const requesterId = String(user._id || user.id);
  const role = user.role;

  if (role === "admin" || role === "supervisor") return true;
  if (String(application.applicantId) === requesterId) return true;
  if (role === "judge") {
    return (application.judgmentIds || []).some((j) => String(j) === requesterId);
  }
  return false;
};

const resolveReportFile = async (filename, user) => {
  if (!filename) return { error: "اسم ملف التقرير مطلوب", status: 400 };

  // استقبل أي صيغة: اسم صافٍ، generated-files/...، أو /generated-files/...
  const normalized = normalizeReportPath(filename).replace(/^\/+/, "");
  const basename = path.basename(normalized);

  const report = await model("Report").findOne({
    $or: [
      { filename: normalized },
      { filename: { $regex: new RegExp(`${escapeRegExp(basename)}$`) } },
    ],
  });
  if (!report) return { error: "التقرير غير موجود", status: 404 };

  const allowed = await checkReportAccess(report, user);
  if (!allowed) return { error: "غير مسموح لك بالوصول لهذا التقرير", status: 403 };

  const diskPath = reportDiskPath(report.filename);
  if (!fs.existsSync(diskPath)) {
    return { error: "ملف التقرير غير موجود على السيرفر", status: 404 };
  }

  return {
    diskPath,
    fileName: path.basename(diskPath),
    mimeType: "application/pdf",
  };
};

/* ------------------------------ statics ------------------------------ */
reportSchema.statics.view = async function (filename, user) {
  return resolveReportFile(filename, user);
};

reportSchema.statics.download = async function (filename, user) {
  return resolveReportFile(filename, user);
};

module.exports = model("Report", reportSchema);
module.exports.reportDiskPath = reportDiskPath;
module.exports.normalizeReportPath = normalizeReportPath;
module.exports.escapeRegExp = escapeRegExp;