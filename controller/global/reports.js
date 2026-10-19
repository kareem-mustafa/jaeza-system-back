const mongoose = require("mongoose");
const fs = require("fs");
const crypto = require("crypto");
const multer = require("multer");
const Report = require("../../models/global/Report");
const Award = require("../../models/global/Award");
const { UploadError, MAX_FILE_SIZE } = require("../../utils/multer");
const {
  findApplicationById,
  getApplicationIdsWhereJudgedBy,
} = require("../../utils/applicationModels");
const { safeUnlink } = require("../../utils/files");
const { logActivity } = require("../../middleware/activityLogger");
const { applicantPopulate } = require("../../utils/academicRefs");

const APPLICANT_FIELDS =
  "fullName email NID scientificDegree university college department";

const reportPopulate = [
  applicantPopulate(APPLICANT_FIELDS),
  { path: "type", select: "title" },
  { path: "category", select: "title" },
  { path: "awardId", select: "title status" },
];

const SERVER_ERROR = "حدث خطأ في الخادم";

const getRequesterId = (req) => String(req.user._id || req.user.id);

const getScopeFilter = async (req) => {
  const requesterId = getRequesterId(req);
  const role = req.user.role;

  if (role === "admin" || role === "supervisor") return {};
  if (role === "applicant") return { applicantId: requesterId };

  if (role === "judge") {
    const appIds = await getApplicationIdsWhereJudgedBy(requesterId);
    return {
      $or: [
        { applicationId: { $in: appIds } },
        { applicantId: requesterId },
      ],
    };
  }

  return null;
};

const mergeFilters = (scope, extra) => {
  const scopeKeys = Object.keys(scope);
  const extraKeys = Object.keys(extra);
  if (!scopeKeys.length) return extra;
  if (!extraKeys.length) return scope;

  const hasOverlap = scopeKeys.some((key) => extraKeys.includes(key));
  return hasOverlap ? { $and: [scope, extra] } : { ...scope, ...extra };
};

const canAccessReport = async (report, user) => {
  const requesterId = String(user._id || user.id);
  const role = user.role;

  if (role === "admin" || role === "supervisor") return true;

  const app = await findApplicationById(
    report.applicationId,
    "applicantId judgmentIds",
  );

  // الطلب المرتبط بالتقرير مش موجود (السجل ناقص) → بنعتبر الوصول مرفوض
  // ونسجّل سطر واحد للمساعدة في التتبع بدل ما نرمي خطأ.
  if (!app) {
    console.warn(
      "reports canAccessReport: application not found",
      "appId=" + String(report.applicationId),
      "reportId=" + String(report._id),
    );
    return false;
  }

  if (String(app.applicantId) === requesterId) return true;

  if (role === "judge") {
    return (app.judgmentIds || []).some((j) => String(j) === requesterId);
  }

  return false;
};

const listReports = async (req, res, extra = {}) => {
  const scope = await getScopeFilter(req);
  if (scope === null) {
    return res
      .status(403)
      .json({ success: false, message: "غير مسموح لك بعرض التقارير" });
  }
  const filter = mergeFilters(scope, extra);
  const reports = await Report.find(filter)
    .populate(reportPopulate)
    .sort({ createdAt: -1 })
    .lean();
  return res.status(200).json({ success: true, data: reports });
};

const getReportById = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res
        .status(400)
        .json({ success: false, message: "معرف التقرير غير صالح" });
    }

    const report = await Report.findById(id).populate(reportPopulate).lean();
    if (!report)
      return res
        .status(404)
        .json({ success: false, message: "التقرير غير موجود" });

    const allowed = await canAccessReport(report, req.user);
    if (!allowed) {
      return res
        .status(403)
        .json({ success: false, message: "غير مسموح لك بعرض هذا التقرير" });
    }

    return res.status(200).json({ success: true, data: report });
  } catch (error) {
    console.error("reports getReportById:", req.params.id, error?.message);
    return res
      .status(500)
      .json({ success: false, message: SERVER_ERROR });
  }
};

const getAllReports = async (req, res) => {
  try {
    return await listReports(req, res);
  } catch (error) {
    console.error("reports getAllReports:", error?.message);
    return res
      .status(500)
      .json({ success: false, message: SERVER_ERROR });
  }
};

const getReportsByJudge = async (req, res) => {
  try {
    const { judgeId } = req.params;
    if (!mongoose.isValidObjectId(judgeId)) {
      return res
        .status(400)
        .json({ success: false, message: "معرف المحكم غير صالح" });
    }

    const applicationIds = await getApplicationIdsWhereJudgedBy(judgeId);
    const extra = applicationIds.length
      ? { applicationId: { $in: applicationIds } }
      : { _id: null };

    return await listReports(req, res, extra);
  } catch (error) {
    console.error("reports getReportsByJudge:", req.params.judgeId, error?.message);
    return res
      .status(500)
      .json({ success: false, message: SERVER_ERROR });
  }
};

const getReportsByUser = async (req, res) => {
  try {
    const { userId } = req.params;
    if (!mongoose.isValidObjectId(userId)) {
      return res
        .status(400)
        .json({ success: false, message: "معرف المستخدم غير صالح" });
    }

    return await listReports(req, res, { applicantId: userId });
  } catch (error) {
    console.error("reports getReportsByUser:", req.params.userId, error?.message);
    return res
      .status(500)
      .json({ success: false, message: SERVER_ERROR });
  }
};

const getReportsByApplication = async (req, res) => {
  try {
    const { applicationId } = req.params;
    if (!mongoose.isValidObjectId(applicationId)) {
      return res
        .status(400)
        .json({ success: false, message: "معرف الطلب غير صالح" });
    }

    return await listReports(req, res, { applicationId });
  } catch (error) {
    console.error("reports getReportsByApplication:", req.params.applicationId, error?.message);
    return res
      .status(500)
      .json({ success: false, message: SERVER_ERROR });
  }
};

const getReportsByAward = async (req, res) => {
  try {
    const { awardId } = req.params;
    if (!mongoose.isValidObjectId(awardId)) {
      return res
        .status(400)
        .json({ success: false, message: "معرف الجائزة غير صالح" });
    }

    return await listReports(req, res, { awardId });
  } catch (error) {
    console.error("reports getReportsByAward:", req.params.awardId, error?.message);
    return res
      .status(500)
      .json({ success: false, message: SERVER_ERROR });
  }
};

const deleteReportById = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res
        .status(400)
        .json({ success: false, message: "معرف التقرير غير صالح" });
    }

    const report = await Report.findById(id);
    if (!report)
      return res
        .status(404)
        .json({ success: false, message: "التقرير غير موجود" });

    const allowed = await canAccessReport(report, req.user);
    if (!allowed) {
      return res
        .status(403)
        .json({ success: false, message: "غير مسموح لك بحذف هذا التقرير" });
    }

    const diskPath = report.filename
      ? Report.reportDiskPath(report.filename)
      : null;

    await report.deleteOne();

    const fileDeleted = await safeUnlink(diskPath);

    await logActivity(req, {
      action: "deleteReport",
      details: report.filename || id,
    });

    return res.status(200).json({
      success: true,
      message: "تم حذف التقرير بنجاح",
      fileDeleted,
    });
  } catch (error) {
    console.error("reports deleteReportById:", req.params.id, error?.message);
    return res
      .status(500)
      .json({ success: false, message: SERVER_ERROR });
  }
};

// الملف بيتحط في مجلد التقارير باسم مؤقت، وبعد التحقق كله بيتنقل لاسمه النهائي
const signedReportStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    fs.promises
      .mkdir(Report.REPORT_DIR, { recursive: true })
      .then(() => cb(null, Report.REPORT_DIR))
      .catch((err) => cb(err));
  },
  filename: (req, file, cb) =>
    cb(null, `tmp_${crypto.randomBytes(8).toString("hex")}.pdf`),
});

const signedReportUpload = multer({
  storage: signedReportStorage,
  limits: { fileSize: MAX_FILE_SIZE, files: 1 },
  fileFilter: (req, file, cb) =>
    file.mimetype === "application/pdf"
      ? cb(null, true)
      : cb(new UploadError("يجب أن يكون التقرير الموقّع بصيغة PDF")),
});

const prepareSignedReportUpload = async (req, res, next) => {
  try {
    const { applicationId } = req.params;
    if (!mongoose.isValidObjectId(applicationId)) {
      return res
        .status(400)
        .json({ success: false, message: "معرف الطلب غير صالح" });
    }

    const application = await findApplicationById(
      applicationId,
      "applicantId judgmentIds awardId referenceCode",
    );
    if (!application)
      return res
        .status(404)
        .json({ success: false, message: "الطلب غير موجود" });

    const requesterId = getRequesterId(req);
    const isAssignedJudge = (application.judgmentIds || []).some(
      (id) => String(id) === requesterId,
    );
    if (req.user.role === "judge" && !isAssignedJudge) {
      return res
        .status(403)
        .json({ success: false, message: "غير مسموح لك برفع تقرير لهذا الطلب" });
    }

    if (!application.awardId) {
      return res
        .status(400)
        .json({ success: false, message: "الطلب غير مرتبط بجائزة" });
    }

    const award = await Award.findById(application.awardId).select(
      "type category",
    );
    if (!award)
      return res
        .status(404)
        .json({ success: false, message: "الجائزة غير موجودة" });
    if (!award.type)
      return res
        .status(400)
        .json({ success: false, message: "بيانات الجائزة غير مكتملة" });

    // النسخة الموقّعة متجيشه غير بعد توليد التقرير الأساسي
    const hasGeneratedReport = await Report.exists({
      applicationId: application._id,
      fileType: { $ne: "upload" },
    });
    if (!hasGeneratedReport) {
      return res.status(409).json({
        success: false,
        message: "يجب توليد التقرير قبل رفع النسخة الموقّعة",
      });
    }

    const refCode =
      String(application.referenceCode || application._id)
        .replace(/[<>:"/\\|?*\x00-\x1F]/g, "")
        .trim() || String(application._id);

    req._signedReport = {
      applicantId: application.applicantId,
      applicationId: application._id,
      awardId: application.awardId,
      type: award.type,
      category: award.category,
      fileName: `تقرير_الطلب_${refCode}_موقّع.pdf`,
    };

    return next();
  } catch (error) {
    return next(error);
  }
};

const uploadApplicationReport = async (req, res) => {
  const file = Array.isArray(req.files) ? req.files[0] : req.file;

  try {
    const meta = req._signedReport;
    if (!meta)
      return res
        .status(400)
        .json({ success: false, message: "بيانات رفع التقرير غير مكتملة" });
    if (!file) {
      return res
        .status(400)
        .json({ success: false, message: "ملف التقرير الموقّع مطلوب (الحقل: file)" });
    }

    const finalPath = Report.reportDiskPath(meta.fileName);
    const backupPath = `${finalPath}.previous`;

    if (fs.existsSync(finalPath)) {
      await fs.promises.rename(finalPath, backupPath);
    }
    try {
      await fs.promises.rename(file.path, finalPath);
    } catch (renameError) {
      if (fs.existsSync(backupPath)) {
        await fs.promises.rename(backupPath, finalPath).catch(() => {});
      }
      throw renameError;
    }
    await safeUnlink(backupPath);

    const uploadedReports = await Report.find({
      applicationId: meta.applicationId,
      fileType: "upload",
    }).sort({ createdAt: 1 });

    let record = uploadedReports[0];
    if (record) {
      record.set({
        applicantId: meta.applicantId,
        awardId: meta.awardId,
        type: meta.type,
        category: meta.category,
        filename: meta.fileName,
      });
      await record.save();

      const duplicates = uploadedReports.slice(1);
      if (duplicates.length) {
        await Report.deleteMany({
          _id: { $in: duplicates.map((d) => d._id) },
        });
        for (const duplicate of duplicates) {
          await safeUnlink(Report.reportDiskPath(duplicate.filename));
        }
      }
    } else {
      record = await Report.create({
        applicantId: meta.applicantId,
        applicationId: meta.applicationId,
        awardId: meta.awardId,
        type: meta.type,
        category: meta.category,
        filename: meta.fileName,
        fileType: "upload",
      });
    }

    await logActivity(req, {
      action: "uploadSignedReport",
      details: meta.fileName,
    });

    return res.status(201).json({
      success: true,
      message: "تم رفع التقرير الموقّع بنجاح",
      data: record,
    });
  } catch (error) {
    if (file?.path) {
      await safeUnlink(file.path);
    }
    console.error("reports uploadApplicationReport:", error?.message);
    return res
      .status(500)
      .json({ success: false, message: "حدث خطأ أثناء رفع التقرير الموقّع" });
  }
};

module.exports = {
  getReportById,
  getAllReports,
  getReportsByJudge,
  getReportsByUser,
  getReportsByApplication,
  getReportsByAward,
  deleteReportById,
  signedReportUpload,
  prepareSignedReportUpload,
  uploadApplicationReport,
};
