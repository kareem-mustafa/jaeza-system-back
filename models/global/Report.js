//التقرير المخرج من النظام
const { Schema, model, Types } = require("mongoose");
const path = require("path");

const PROJECT_ROOT = path.join(__dirname, "../../");
const REPORT_DIR = path.join(PROJECT_ROOT, "generated-files", "scientificPublishing");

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

/* ------------------------------ model ------------------------------ */
module.exports = model("Report", reportSchema);
module.exports.reportDiskPath = reportDiskPath;
module.exports.normalizeReportPath = normalizeReportPath;
module.exports.escapeRegExp = escapeRegExp;