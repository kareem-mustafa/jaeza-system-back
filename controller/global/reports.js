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

  { path: "createdBy", select: "fullName role" },
];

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

  // بحثا الاسم والمرجع مستقلان — يُبدآن معًا
  const [users, apps] = await Promise.all([
    uploaderName && String(uploaderName).trim()
      ? User.find({
          fullName: new RegExp(Report.escapeRegExp(String(uploaderName).trim()), "i"),
        })
          .select("_id")
          .lean()
      : null,
    refNumber && String(refNumber).trim()
      ? Promise.all(
          APPLICATION_MODELS.map((Model) =>
            Model.find({
              referenceCode: new RegExp(Report.escapeRegExp(String(refNumber).trim()), "i"),
            })
              .select("_id")
              .lean(),
          ),
        )
      : null,
  ]);
  if (users) extra.createdBy = { $in: users.map((u) => u._id) };
  if (apps) extra.applicationId = { $in: apps.flat().map((a) => a._id) };

  return extra;
};

const getRequesterId = (req) => String(req.user._id || req.user.id);

const safeNameSegment = (value) =>
  String(value || "")
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, "")
    .replace(/[^\w\u0600-\u06FF-]+/g, "_")
    .replace(/^_+|_+$/g, "");

const SUPERVISOR_ROLES = ["admin", "supervisor"];

// معرّف منشئ التقرير — from قد يكون ObjectId خامًا أو populated object
const reportCreatorId = (report) => {
  const creator = report?.createdBy;
  if (!creator) return null;
  return String(creator._id || creator.id || creator);
};

// هل التقرير من إنشاء/رفع admin أو supervisor؟
// التقارير المرفوعة تحمل uploaderRole، والمولّدة تُنسب عبر createdBy (دوره يُجلب من المستخدم)
const isSupervisorReport = async (report) => {
  if (report?.uploaderRole) return SUPERVISOR_ROLES.includes(report.uploaderRole);
  const creatorId = reportCreatorId(report);
  if (!creatorId || creatorId === "[object Object]") return false;
  const creator = await User.findById(creatorId).select("role").lean();
  return SUPERVISOR_ROLES.includes(creator?.role);
};

const getSupervisorUserIds = async () => {
  const supervisors = await User.find({ role: { $in: SUPERVISOR_ROLES } })
    .select("_id")
    .lean();
  return supervisors.map((u) => u._id);
};

// شرط «تقرير supervisor/admin» داخل $or — بالدور المسجّل أو بمعرّف المنشئ
const supervisorReportCondition = (supervisorIds) => ({
  $or: [
    { uploaderRole: { $in: SUPERVISOR_ROLES } },
    { createdBy: { $in: supervisorIds } },
  ],
});

// «تقاريري»: التقرير النهائي الموقّع من supervisor/admin على طلبات المستخدم كمقدّم
const buildMineScope = (requesterId, supervisorIds) => ({
  applicantId: requesterId,
  ...supervisorReportCondition(supervisorIds),
  fileType: "upload",
});

/**
 * نطاق الرؤية حسب الدور والصفحة (assigned = الافتراضي، mine = «تقاريري»):
 *  - admin/supervisor: كل التقارير.
 *  - applicant: تقاريري دائمًا (الموقّع النهائي من supervisor/admin على طلباته).
 *  - judge/assigned: تقارير الطلبات المسندة إليه التي أنشأها/رفعها هو،
 *    أو تقارير supervisor/admin على نفس الطلبات. (تقارير محكّمين آخرين مخفية)
 *  - judge/mine: كالمتقدم تمامًا — طلباته كمقدّم والموقّع النهائي من supervisor/admin عليها.
 */
const buildScopeFilter = (role, requesterId, { mine = false, supervisorIds = [], assignedIds = [] } = {}) => {
  if (role === "admin" || role === "supervisor") return {};

  if (role === "applicant" || mine) {
    return role === "applicant" || role === "judge"
      ? buildMineScope(requesterId, supervisorIds)
      : null;
  }

  if (role === "judge") {
    if (!assignedIds.length) return { _id: null };
    return {
      applicationId: { $in: assignedIds },
      $or: [
        { createdBy: requesterId },
        supervisorReportCondition(supervisorIds),
      ],
    };
  }

  return null;
};

const getScopeFilter = async (req) => {
  const requesterId = getRequesterId(req);
  const { role } = req.user;
  const mine = req.query?.scope === "mine";

  if (role === "admin" || role === "supervisor") return {};

  const [supervisorIds, assignedIds] = await Promise.all([
    getSupervisorUserIds(),
    role === "judge" && !mine
      ? getApplicationIdsWhereJudgedBy(requesterId)
      : Promise.resolve([]),
  ]);

  return buildScopeFilter(role, requesterId, { mine, supervisorIds, assignedIds });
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

  // منشئ التقرير نفسه (محكّم أنشأه/رفعه أثناء التحكيم)
  if (reportCreatorId(report) === requesterId) return true;

  const app = await findApplicationById(
    report.applicationId?._id || report.applicationId,
    "applicantId judgmentIds",
  );
  if (!app) return false;

  // محكّم على هذا الطلب: تقارير supervisor/admin عليه فقط (تقارير المحكّمين الآخرين مخفية)
  const isAssignedJudge = (app.judgmentIds || []).some(
    (id) => String(id) === requesterId,
  );
  if (role === "judge" && isAssignedJudge) {
    return isSupervisorReport(report);
  }

  // «تقاريري»: صاحب الطلب يرى التقرير النهائي الموقّع من supervisor/admin على طلبه فقط
  if (String(app.applicantId) !== requesterId) return false;
  if (report.fileType !== "upload") return false;
  return isSupervisorReport(report);
};

// الحذف: admin/supervisor دائمًا، أو منشئ التقرير نفسه — لا يتوسّع بصلاحية العرض
const canDeleteReport = (report, user) => {
  const requesterId = String(user._id || user.id);
  if (SUPERVISOR_ROLES.includes(user.role)) return true;
  return reportCreatorId(report) === requesterId;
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

    if (!canDeleteReport(report, req.user)) {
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

    if (!hasGeneratedReport) {
      return res.status(409).json({ success: false, code: "REPORT_NOT_GENERATED", ...GLOBAL_ERRORS.REPORT_NOT_GENERATED });
    }

    const refCode =
      String(application.referenceCode || application._id)
        .replace(/[<>:"/\\|?*\x00-\x1F]/g, "")
        .trim() || String(application._id);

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
      createdBy: getRequesterId(req), 
      uploaderRole: req.user.role, 
    };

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
  buildScopeFilter,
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