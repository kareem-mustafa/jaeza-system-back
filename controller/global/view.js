const fs = require("fs");
const path = require("path");
const Attachment = require("../../models/global/Attachment");
const Report = require("../../models/global/Report");
const { urlToDiskPath } = require("../../utils/files");
const {
  reportDiskPath,
  normalizeReportPath,
  escapeRegExp,
} = require("../../models/global/Report");

const APPLICATION_MODELS = [
  require("../../models/scientificPublishing/Application"),
  require("../../models/encouraging/ApplicationGeneralSector"),
  require("../../models/encouraging/ApplicationHumanSector"),
  require("../../models/appreciation/ApplicationGeneralSector"),
  require("../../models/appreciation/ApplicationHumanSector"),
  require("../../models/superiority/ApplicationGeneralSector"),
  require("../../models/superiority/ApplicationHumanSector"),
];

const getRequesterId = (req) => String(req.user._id || req.user.id);

const findApplicationById = async (applicationId) => {
  if (!applicationId) return null;
  for (const Model of APPLICATION_MODELS) {
    const app = await Model.findById(applicationId).lean();
    if (app) return app;
  }
  return null;
};

const hasAccess = async (applicationId, user) => {
  const requesterId = getRequesterId({ user });
  const role = user.role;

  if (role === "admin" || role === "supervisor") return true;

  const application = await findApplicationById(applicationId);
  if (!application) return false;

  if (String(application.applicantId) === requesterId) return true;
  if (role === "judge") {
    return (application.judgmentIds || []).some(
      (j) => String(j) === requesterId,
    );
  }
  return false;
};

const buildAttachmentResult = (attachment) => {
  const diskPath = urlToDiskPath(attachment.url);
  if (!fs.existsSync(diskPath))
    return { error: "الملف غير موجود على السيرفر", status: 404 };
  return {
    diskPath,
    mimeType: attachment.mimeType,
    fileName: attachment.fileName,
  };
};

const buildReportResult = (report) => {
  const diskPath = reportDiskPath(report.filename);
  if (!fs.existsSync(diskPath))
    return { error: "ملف التقرير غير موجود على السيرفر", status: 404 };
  return {
    diskPath,
    mimeType: "application/pdf",
    fileName: path.basename(diskPath),
  };
};

const resolveFile = async ({ id, url, filename }, user) => {
  if (id) {
    const attachment = await Attachment.findById(id).lean();
    if (attachment) {
      const allowed = await hasAccess(attachment.applicationId, user);
      if (!allowed)
        return { error: "غير مسموح لك بالوصول لهذا الملف", status: 403 };
      return buildAttachmentResult(attachment);
    }

    const report = await Report.findById(id).lean();
    if (report) {
      const allowed = await hasAccess(report.applicationId, user);
      if (!allowed)
        return { error: "غير مسموح لك بالوصول لهذا التقرير", status: 403 };
      return buildReportResult(report);
    }

    return { error: "الملف غير موجود", status: 404 };
  }

  if (url) {
    const attachment = await Attachment.findOne({ url }).lean();
    if (attachment) {
      const allowed = await hasAccess(attachment.applicationId, user);
      if (!allowed)
        return { error: "غير مسموح لك بالوصول لهذا الملف", status: 403 };
      return buildAttachmentResult(attachment);
    }

    const normalized = normalizeReportPath(url).replace(/^\/+/, "");
    const basename = path.basename(normalized);
    const report = await Report.findOne({
      $or: [
        { filename: normalized },
        { filename: { $regex: new RegExp(`${escapeRegExp(basename)}$`) } },
      ],
    }).lean();
    if (report) {
      const allowed = await hasAccess(report.applicationId, user);
      if (!allowed)
        return { error: "غير مسموح لك بالوصول لهذا التقرير", status: 403 };
      return buildReportResult(report);
    }
  }

  if (filename) {
    const normalized = normalizeReportPath(filename).replace(/^\/+/, "");
    const basename = path.basename(normalized);
    const report = await Report.findOne({
      $or: [
        { filename: normalized },
        { filename: { $regex: new RegExp(`${escapeRegExp(basename)}$`) } },
      ],
    }).lean();
    if (report) {
      const allowed = await hasAccess(report.applicationId, user);
      if (!allowed)
        return { error: "غير مسموح لك بالوصول لهذا التقرير", status: 403 };
      return buildReportResult(report);
    }
  }

  if (!url && !filename) return { error: "رابط الملف مطلوب", status: 400 };

  const diskPath = urlToDiskPath(url || filename);
  if (!fs.existsSync(diskPath))
    return { error: "الملف غير موجود على السيرفر", status: 404 };

  const ext = path.extname(diskPath).toLowerCase();
  const mimeMap = {
    ".pdf": "application/pdf",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
  };
  return {
    diskPath,
    mimeType: mimeMap[ext] || "application/octet-stream",
    fileName: path.basename(diskPath),
  };
};

const viewAttachment = async (req, res, next) => {
  try {
    const result = await resolveFile(
      {
        id: req.query.id || req.query.attachmentId,
        url: req.query.url,
        filename: req.query.filename,
      },
      req.user,
    );
    if (result.error) {
      return res
        .status(result.status)
        .json({ success: false, message: result.error });
    }
    res.setHeader("Content-Type", result.mimeType);
    res.setHeader(
      "Content-Disposition",
      `inline; filename="${encodeURIComponent(result.fileName)}"`,
    );
    return fs.createReadStream(result.diskPath).pipe(res);
  } catch (err) {
    return next(err);
  }
};

const downloadAttachment = async (req, res, next) => {
  try {
    const result = await resolveFile(
      {
        id: req.query.id || req.query.attachmentId,
        url: req.query.url,
        filename: req.query.filename,
      },
      req.user,
    );
    if (result.error) {
      return res
        .status(result.status)
        .json({ success: false, message: result.error });
    }
    res.setHeader("Content-Type", result.mimeType);
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${encodeURIComponent(result.fileName)}"`,
    );
    return fs.createReadStream(result.diskPath).pipe(res);
  } catch (err) {
    return next(err);
  }
};

const viewReport = async (req, res, next) => {
  try {
    const result = await resolveFile(
      {
        id: req.query.id || req.query.reportId,
        url: req.query.url,
        filename: req.query.filename || req.query.name,
      },
      req.user,
    );
    if (result.error) {
      return res
        .status(result.status)
        .json({ success: false, message: result.error });
    }
    res.setHeader("Content-Type", result.mimeType);
    res.setHeader(
      "Content-Disposition",
      `inline; filename="${encodeURIComponent(result.fileName)}"`,
    );
    return fs.createReadStream(result.diskPath).pipe(res);
  } catch (err) {
    return next(err);
  }
};

const downloadReport = async (req, res, next) => {
  try {
    const result = await resolveFile(
      {
        id: req.query.id || req.query.reportId,
        url: req.query.url,
        filename: req.query.filename || req.query.name,
      },
      req.user,
    );
    if (result.error) {
      return res
        .status(result.status)
        .json({ success: false, message: result.error });
    }
    res.setHeader("Content-Type", result.mimeType);
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${encodeURIComponent(result.fileName)}"`,
    );
    return fs.createReadStream(result.diskPath).pipe(res);
  } catch (err) {
    return next(err);
  }
};

module.exports = {
  viewAttachment,
  downloadAttachment,
  viewReport,
  downloadReport,
};
