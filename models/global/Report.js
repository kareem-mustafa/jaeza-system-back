//التقرير المخرج من النظام
const { Schema, model, Types } = require("mongoose");
const path = require("path");

const PROJECT_ROOT = path.join(__dirname, "../../");
const REPORT_DIR = path.join(PROJECT_ROOT, "generated-files", "scientificPublishing");

const reportSchema = new Schema(
  {
    _id: { type: Types.ObjectId, auto: true },
    awardId: { type: Types.ObjectId, ref: "Award" },
    applicantId: { type: Types.ObjectId, ref: "User" },
    applicationId: { type: Types.ObjectId, ref: "ScientificPublishingApplication" },
    /* مين اللي أنشأ التقرير — بيستخدم في الصلاحيات (المحكّم يشوف تقريره هو بس) */
    createdBy: { type: Types.ObjectId, ref: "User" },
    /* دور رافع التقرير الموقّع (admin/supervisor/judge) —
     * المتقدم يشوف رفعات المشرفين فقط، والمحكّم رفعاته هو */
    uploaderRole: {
      type: String,
      enum: ["admin", "supervisor", "judge"],
      default: null,
    },
    type: { type: Types.ObjectId, ref: "Prize", required: true },
    category: { type: Types.ObjectId, ref: "Category" },
    fileType: { type: String, enum: ["upload", "generated"] },
    filename: { type: String },
  },
  { timestamps: true },
);

// تقرير مولَّد + تقرير موقّع بيتعايشوا جنب بعض لنفس الطلب
reportSchema.index({ applicationId: 1 });
reportSchema.index({ applicantId: 1 });
reportSchema.index({ awardId: 1 });
// البحث عن تقارير الطلب حسب نوعها (مولَّد / موقّع)
reportSchema.index({ applicationId: 1, fileType: 1 });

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
module.exports.REPORT_DIR = REPORT_DIR;
module.exports.reportDiskPath = reportDiskPath;
module.exports.normalizeReportPath = normalizeReportPath;
module.exports.escapeRegExp = escapeRegExp;