const fs = require("fs");
const path = require("path");
const Attachment = require("../../models/global/Attachment");
const Report = require("../../models/global/Report");
const Application = require("../../models/scientificPublishing/Application");
const { urlToDiskPath } = require("../../utils/scientificPublishingFiles");

const getRequesterId = (req) => String(req.user._id || req.user.id);

const hasAccess = async (applicationId, user) => {
  const application = await Application.findById(applicationId);
  if (!application) return false;

  const requesterId = getRequesterId({ user });
  const role = user.role;

  if (role === "admin" || role === "supervisor") return true;
  if (String(application.applicantId) === requesterId) return true;
  if (role === "judge") {
    return (application.judgmentIds || []).some((j) => String(j) === requesterId);
  }
  return false;
};

const resolveUrl = async (fileUrl, user) => {
  if (!fileUrl) return { error: "رابط الملف مطلوب", status: 400 };

  const diskPath = urlToDiskPath(fileUrl);
  if (!fs.existsSync(diskPath)) return { error: "الملف غير موجود على السيرفر", status: 404 };

  const attachment = await Attachment.findOne({ url: fileUrl });
  if (attachment) {
    const allowed = await hasAccess(attachment.applicationId, user);
    if (!allowed) return { error: "غير مسموح لك بالوصول لهذا الملف", status: 403 };
    return { diskPath, mimeType: attachment.mimeType, fileName: attachment.fileName };
  }

  const ext = path.extname(diskPath).toLowerCase();
  const mimeMap = {
    ".pdf": "application/pdf",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
  };
  const mimeType = mimeMap[ext] || "application/octet-stream";
  const fileName = path.basename(diskPath);

  return { diskPath, mimeType, fileName };
};

const viewAttachment = async (req, res, next) => {
  try {
    const result = await resolveUrl(req.query.url, req.user);
    if (result.error) {
      return res.status(result.status).json({ success: false, message: result.error });
    }
    res.setHeader("Content-Type", result.mimeType);
    res.setHeader("Content-Disposition", `inline; filename="${encodeURIComponent(result.fileName)}"`);
    return fs.createReadStream(result.diskPath).pipe(res);
  } catch (err) {
    return next(err);
  }
};

const downloadAttachment = async (req, res, next) => {
  try {
    const result = await resolveUrl(req.query.url, req.user);
    if (result.error) {
      return res.status(result.status).json({ success: false, message: result.error });
    }
    res.setHeader("Content-Type", result.mimeType);
    res.setHeader("Content-Disposition", `attachment; filename="${encodeURIComponent(result.fileName)}"`);
    return fs.createReadStream(result.diskPath).pipe(res);
  } catch (err) {
    return next(err);
  }
};

const viewReport = async (req, res, next) => {
  try {
    const filename = req.query.filename || req.query.url;
    const result = await Report.view(filename, req.user);
    if (result.error) {
      return res.status(result.status).json({ success: false, message: result.error });
    }
    res.setHeader("Content-Type", result.mimeType);
    res.setHeader("Content-Disposition", `inline; filename="${encodeURIComponent(result.fileName)}"`);
    return fs.createReadStream(result.diskPath).pipe(res);
  } catch (err) {
    return next(err);
  }
};

const downloadReport = async (req, res, next) => {
  try {
    const filename = req.query.filename || req.query.url;
    const result = await Report.download(filename, req.user);
    if (result.error) {
      return res.status(result.status).json({ success: false, message: result.error });
    }
    res.setHeader("Content-Type", result.mimeType);
    res.setHeader("Content-Disposition", `attachment; filename="${encodeURIComponent(result.fileName)}"`);
    return fs.createReadStream(result.diskPath).pipe(res);
  } catch (err) {
    return next(err);
  }
};

module.exports = { viewAttachment, downloadAttachment, viewReport, downloadReport };
