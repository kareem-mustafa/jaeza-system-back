const mongoose = require("mongoose");
const { GLOBAL_ERRORS } = require("../../config/formRules");
const fs = require("fs");
const crypto = require("crypto");
const multer = require("multer");
const Report = require("../../models/global/Report");
const Award = require("../../models/global/Award");
const User = require("../../models/global/User");
const { UploadError, MAX_FILE_SIZE } = require("../../utils/multer");
const {
  findApplicationById,
  getApplicationIdsWhereJudgedBy,
  APPLICATION_MODELS,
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
  /* صاحب التقرير: من أنشأه أو رفعه (لا صاحب الطلب) */
  { path: "createdBy", select: "fullName role" },
];

/* رقم الجائزة المرجعي (مثل AHA-0001): يُدمج من طلبات كل الجوائز —
 * populate applicationId مرتبط بنموذج واحد ولا يغطي Collections الجوائز الأخرى */
const attachReferenceCodes = async (reports) => {
  const ids = [
    ...new Set(
      reports
        .map((r) => String(r?.applicationId?._id || r?.applicationId || ""))
        .filter(Boolean),
    ),
  ];
  if (!ids.length) return;
  const docs = await Promise.all(
    APPLICATION_MODELS.map((Model) =>
      Model.find({ _id: { $in: ids } }).select("_id referenceCode").lean(),
    ),
  );
  const codeById = new Map(docs.flat().map((a) => [String(a._id), a.referenceCode]));
  reports.forEach((r) => {
    const id = r?.applicationId?._id || r?.applicationId;
    const code = codeById.get(String(id));
    if (!code) return;
    if (r.applicationId && typeof r.applicationId === "object") {
      r.applicationId.referenceCode = code;
    } else {
      r.applicationId = { referenceCode: code };
    }
  });
};

/* فلاتر البحث الاختيارية: الجائزة / اسم من أنشأ أو رفع الملف / رقم الجائزة المرجعي */
const invalidIdError = () => {
  const err = new Error(GLOBAL_ERRORS.INVALID_ID.message);
  err.status = 400;
  err.code = "INVALID_ID";
  err.payload = GLOBAL_ERRORS.INVALID_ID;
  return err;
};

const buildSearchFilters = async (req) => {
  const { awardId, uploaderName, refNumber } = req.query || {};
  const extra = {};

  if (awardId && String(awardId).trim()) {
    if (!mongoose.isValidObjectId(String(awardId))) throw invalidIdError();
    extra.awardId = String(awardId);
  }

  if (uploaderName && String(uploaderName).trim()) {
    const rx = new RegExp(Report.escapeRegExp(String(uploaderName).trim()), "i");
    const users = await User.find({ fullName: rx }).select("_id").lean();
    extra.createdBy = { $in: users.map((u) => u._id) };
  }

  if (refNumber && String(refNumber).trim()) {
    const rx = new RegExp(Report.escapeRegExp(String(refNumber).trim()), "i");
    const apps = await Promise.all(
      APPLICATION_MODELS.map((Model) =>
        Model.find({ referenceCode: rx }).select("_id").lean(),
      ),
    );
    const ids = apps.flat().map((a) => a._id);
    extra.applicationId = { $in: ids };
  }

  return extra;
};


const getRequesterId = (req) => String(req.user._id || req.user.id);

/* مقطع اسم آمن من اسم الرافع — نفس أسلوب تسمية تقارير generated لكل محكّم
 * (`{ref}-judge-{اسم}`) عشان تقارير المواقع لكل محكّم ما تفضّش فوق بعضها. */
const safeNameSegment = (value) =>
  String(value || "")
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, "")
    .replace(/[^\w\u0600-\u06FF-]+/g, "_")
    .replace(/^_+|_+$/g, "");

const SUPERVISOR_ROLES = ["admin", "supervisor"];

const getScopeFilter = async (req) => {
  const requesterId = getRequesterId(req);
  const { role } = req.user;

  if (role === "admin" || role === "supervisor") return {};

  // المتقدم: تقرير المشرف الموقّع فقط (رفعة أدمن/مشرف) لطلباته —
  // أي تقرير آخر (مولّد أو رفعة محكّم) مش ظاهر له
  const supervisorSigned = {
    fileType: "upload",
    uploaderRole: { $in: SUPERVISOR_ROLES },
  };
  if (role === "applicant") {
    return { applicantId: requesterId, ...supervisorSigned };
  }

  if (role === "judge") {
    // المحكّم: التقارير اللى هو أنشأها أو رفعها فقط
    // + (كمتقدم لطلب شخصي) تقرير مشرف طلبه الموقّع
    return {
      $or: [
        { createdBy: requesterId },
        { applicantId: requesterId, ...supervisorSigned },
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
  const { role } = user;

  if (SUPERVISOR_ROLES.includes(role)) return true;

  // رافع التقرير نفسه (المحكّم اللي أنشأه أو رفعه)
  if (report.createdBy && String(report.createdBy) === requesterId) return true;

  // صاحب الطلب: تقرير المشرف الموقّع فقط — أي تقرير آخر مرفوض
  const app = await findApplicationById(report.applicationId, "applicantId");
  if (!app || String(app.applicantId) !== requesterId) return false;
  if (report.fileType !== "upload") return false;
  if (report.uploaderRole) return SUPERVISOR_ROLES.includes(report.uploaderRole);
  // سجل قديم من غير uploaderRole: نرجع لدور الرافع من قاعدة البيانات
  const uploader = await User.findById(report.createdBy).select("role").lean();
  return SUPERVISOR_ROLES.includes(uploader?.role);
};

const listReports = async (req, res, extra = {}) => {
  const scope = await getScopeFilter(req);
  if (scope === null) {
    return res.status(403).json({ success: false, code: "REPORTS_FORBIDDEN", ...GLOBAL_ERRORS.REPORTS_FORBIDDEN });
  }

  const searchExtra = await buildSearchFilters(req);
  const filter = mergeFilters(mergeFilters(scope, extra), searchExtra);
  const buildQuery = () =>
    Report.find(filter)
      .populate(reportPopulate)
      .sort({ createdAt: -1, _id: -1 });

  const { page: pageParam, limit: limitParam } = req.query;

  if (pageParam === undefined && limitParam === undefined) {
    const data = await buildQuery().lean();
    await attachReferenceCodes(data);
    return res.status(200).json({
      success: true,
      data,
      total: data.length,
      page: 1,
      pages: 1,
      limit: data.length,
    });
  }

  const page = pageParam ?? 1;
  const limit = limitParam ?? 10;
  const [data, total] = await Promise.all([
    buildQuery()
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Report.countDocuments(filter),
  ]);
  await attachReferenceCodes(data);

  return res.status(200).json({
    success: true,
    data,
    total,
    page,
    pages: Math.max(1, Math.ceil(total / limit)),
    limit,
  });
};

const getReportById = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ success: false, code: "INVALID_ID", ...GLOBAL_ERRORS.INVALID_ID });
    }

    const report = await Report.findById(id).populate(reportPopulate).lean();
    if (!report) return res.status(404).json({ success: false, code: "REPORT_NOT_FOUND", ...GLOBAL_ERRORS.REPORT_NOT_FOUND });

    if (!(await canAccessReport(report, req.user))) {
      return res.status(403).json({ success: false, code: "REPORT_FORBIDDEN", ...GLOBAL_ERRORS.REPORT_FORBIDDEN });
    }

    await attachReferenceCodes([report]);
    return res.status(200).json({ success: true, data: report });
  } catch (error) {
    return next(error);
  }
};

const getAllReports = async (req, res, next) => {
  try {
    return await listReports(req, res);
  } catch (error) {
    return next(error);
  }
};

const getReportsByJudge = async (req, res, next) => {
  try {
    const { judgeId } = req.params;
    if (!mongoose.isValidObjectId(judgeId)) {
      return res.status(400).json({ success: false, code: "INVALID_ID", ...GLOBAL_ERRORS.INVALID_ID });
    }

    const applicationIds = await getApplicationIdsWhereJudgedBy(judgeId);
    const extra = applicationIds.length
      ? { applicationId: { $in: applicationIds } }
      : { _id: null };

    return await listReports(req, res, extra);
  } catch (error) {
    return next(error);
  }
};

const getReportsByUser = async (req, res, next) => {
  try {
    const { userId } = req.params;
    if (!mongoose.isValidObjectId(userId)) {
      return res.status(400).json({ success: false, code: "INVALID_ID", ...GLOBAL_ERRORS.INVALID_ID });
    }

    return await listReports(req, res, { applicantId: userId });
  } catch (error) {
    return next(error);
  }
};

const getReportsByApplication = async (req, res, next) => {
  try {
    const { applicationId } = req.params;
    if (!mongoose.isValidObjectId(applicationId)) {
      return res.status(400).json({ success: false, code: "INVALID_ID", ...GLOBAL_ERRORS.INVALID_ID });
    }

    return await listReports(req, res, { applicationId });
  } catch (error) {
    return next(error);
  }
};

const getReportsByAward = async (req, res, next) => {
  try {
    const { awardId } = req.params;
    if (!mongoose.isValidObjectId(awardId)) {
      return res.status(400).json({ success: false, code: "INVALID_ID", ...GLOBAL_ERRORS.INVALID_ID });
    }

    return await listReports(req, res, { awardId });
  } catch (error) {
    return next(error);
  }
};

const deleteReportById = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ success: false, code: "INVALID_ID", ...GLOBAL_ERRORS.INVALID_ID });
    }

    const report = await Report.findById(id);
    if (!report) return res.status(404).json({ success: false, code: "REPORT_NOT_FOUND", ...GLOBAL_ERRORS.REPORT_NOT_FOUND });

    if (!(await canAccessReport(report, req.user))) {
      return res.status(403).json({ success: false, code: "REPORT_FORBIDDEN_DELETE", ...GLOBAL_ERRORS.REPORT_FORBIDDEN_DELETE });
    }

    const diskPath = report.filename
      ? Report.reportDiskPath(report.filename)
      : null;

    await report.deleteOne();

    const [fileDeleted] = await Promise.all([
      safeUnlink(diskPath),
      logActivity(req, {
        action: "deleteReport",
        details: report.filename || id,
      }),
    ]);

    return res.status(200).json({
      success: true,
      message: "تم حذف التقرير بنجاح",
      fileDeleted,
    });
  } catch (error) {
    return next(error);
  }
};

// الملف بيتحفظ باسم مؤقت وبعد التحقق بيتنقل لاسمه النهائي
const signedReportStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    fs.promises
      .mkdir(Report.REPORT_DIR, { recursive: true })
      .then(() => cb(null, Report.REPORT_DIR))
      .catch(cb);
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
      : cb(new UploadError("REPORT_FILE_TYPE_INVALID")),
});

const prepareSignedReportUpload = async (req, res, next) => {
  try {
    const { applicationId } = req.params;
    if (!mongoose.isValidObjectId(applicationId)) {
      return res.status(400).json({ success: false, code: "INVALID_ID", ...GLOBAL_ERRORS.INVALID_ID });
    }

    const application = await findApplicationById(
      applicationId,
      "applicantId judgmentIds awardId referenceCode",
    );
    if (!application) return res.status(404).json({ success: false, code: "APPLICATION_NOT_FOUND", ...GLOBAL_ERRORS.APPLICATION_NOT_FOUND });

    const requesterId = getRequesterId(req);
    const isAssignedJudge = (application.judgmentIds || []).some(
      (id) => String(id) === requesterId,
    );
    if (req.user.role === "judge" && !isAssignedJudge) {
      return res.status(403).json({ success: false, code: "REPORT_FORBIDDEN_UPLOAD", ...GLOBAL_ERRORS.REPORT_FORBIDDEN_UPLOAD });
    }

    if (!application.awardId) {
      return res.status(400).json({ success: false, code: "APPLICATION_HAS_NO_AWARD", ...GLOBAL_ERRORS.APPLICATION_HAS_NO_AWARD });
    }

    const [award, hasGeneratedReport] = await Promise.all([
      Award.findById(application.awardId).select("type category").lean(),
      Report.exists({
        applicationId: application._id,
        fileType: { $ne: "upload" },
      }),
    ]);

    if (!award) return res.status(404).json({ success: false, code: "AWARD_NOT_FOUND", ...GLOBAL_ERRORS.AWARD_NOT_FOUND });
    if (!award.type) return res.status(400).json({ success: false, code: "AWARD_DATA_INCOMPLETE", ...GLOBAL_ERRORS.AWARD_DATA_INCOMPLETE });

    // النسخة الموقّعة لا تُرفع إلا بعد توليد التقرير الأساسي
    if (!hasGeneratedReport) {
      return res.status(409).json({ success: false, code: "REPORT_NOT_GENERATED", ...GLOBAL_ERRORS.REPORT_NOT_GENERATED });
    }

    const refCode =
      String(application.referenceCode || application._id)
        .replace(/[<>:"/\\|?*\x00-\x1F]/g, "")
        .trim() || String(application._id);

    /* اسم الملف بيتمايز برافعه (زي تقارير generated لكل محكّم) —
     * كذا محكّم ممكن يرفع تقرير موقع لنفس الطلب بدون ما الرفعة تفضّ على التاني. */
    const uploader = await User.findById(requesterId)
      .select("fullName name")
      .lean();
    const uploaderSegment =
      safeNameSegment(uploader?.fullName || uploader?.name) ||
      safeNameSegment(requesterId) ||
      "رافع";

    req._signedReport = {
      applicantId: application.applicantId,
      applicationId: application._id,
      awardId: application.awardId,
      type: award.type,
      category: award.category,
      fileName: `تقرير_الطلب_${refCode}_موقّع_${uploaderSegment}.pdf`,
    };

    return next();
  } catch (error) {
    return next(error);
  }
};

const uploadApplicationReport = async (req, res, next) => {
  const file = Array.isArray(req.files) ? req.files[0] : req.file;

  try {
    const meta = req._signedReport;
    if (!meta) return res.status(400).json({ success: false, code: "REPORT_UPLOAD_META_MISSING", ...GLOBAL_ERRORS.REPORT_UPLOAD_META_MISSING });
    if (!file) {
      return res.status(400).json({ success: false, code: "REPORT_FILE_REQUIRED", ...GLOBAL_ERRORS.REPORT_FILE_REQUIRED });
    }

    const finalPath = Report.reportDiskPath(meta.fileName);
    const backupPath = `${finalPath}.previous`;

    const hadPrevious = await fs.promises.rename(finalPath, backupPath).then(
      () => true,
      (error) => {
        if (error.code === "ENOENT") return false;
        throw error;
      },
    );

    try {
      await fs.promises.rename(file.path, finalPath);
    } catch (renameError) {
      if (hadPrevious) {
        await fs.promises.rename(backupPath, finalPath).catch(() => {});
      }
      throw renameError;
    }
    if (hadPrevious) await safeUnlink(backupPath);

    const reportData = {
      applicantId: meta.applicantId,
      awardId: meta.awardId,
      type: meta.type,
      category: meta.category,
      filename: meta.fileName,
      createdBy: getRequesterId(req), // بيتستخدم في صلاحيات الوصول
      uploaderRole: req.user.role, // المتقدم يشوف رفعات المشرفين فقط
    };

    // سجل الرفعة بيتحدد بالرافع نفسه — كل محكّم ليه سجله وملفه،
    // وإعادة الرفعة بتستبدل تقرير صاحبها بس مش تقارير المحكّمين الآخرين.
    const [record, ...duplicates] = await Report.find({
      applicationId: meta.applicationId,
      fileType: "upload",
      createdBy: getRequesterId(req),
    }).sort({ createdAt: 1 });

    let saved;
    if (record) {
      record.set(reportData);
      saved = await record.save();

      if (duplicates.length) {
        await Report.deleteMany({
          _id: { $in: duplicates.map((d) => d._id) },
        });
        await Promise.all(
          duplicates.map((d) => safeUnlink(Report.reportDiskPath(d.filename))),
        );
      }
    } else {
      saved = await Report.create({
        ...reportData,
        applicationId: meta.applicationId,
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
      data: saved,
    });
  } catch (error) {
    if (file?.path) await safeUnlink(file.path);
    console.error("reports uploadApplicationReport:", error?.message);
    return res.status(500).json({ success: false, code: "REPORT_UPLOAD_FAILED", ...GLOBAL_ERRORS.REPORT_UPLOAD_FAILED });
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