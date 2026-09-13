const fs = require("fs");
const Attachment = require("../../models/global/Attachment");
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

const resolveAttachment = async (attachmentId, user) => {
  const attachment = await Attachment.findById(attachmentId);
  if (!attachment) return { error: "الملف غير موجود", status: 404 };

  const allowed = await hasAccess(attachment.applicationId, user);
  if (!allowed) return { error: "غير مسموح لك بالوصول لهذا الملف", status: 403 };

  const diskPath = urlToDiskPath(attachment.url);
  if (!fs.existsSync(diskPath)) return { error: "الملف غير موجود على السيرفر", status: 404 };

  return { diskPath, attachment };
};

const viewAttachment = async (req, res, next) => {
  try {
    const result = await resolveAttachment(req.params.id, req.user);
    if (result.error) {
      return res.status(result.status).json({ success: false, message: result.error });
    }
    res.setHeader("Content-Type", result.attachment.mimeType);
    res.setHeader("Content-Disposition", `inline; filename="${encodeURIComponent(result.attachment.fileName)}"`);
    return fs.createReadStream(result.diskPath).pipe(res);
  } catch (err) {
    return next(err);
  }
};

const downloadAttachment = async (req, res, next) => {
  try {
    const result = await resolveAttachment(req.params.id, req.user);
    if (result.error) {
      return res.status(result.status).json({ success: false, message: result.error });
    }
    res.setHeader("Content-Type", result.attachment.mimeType);
    res.setHeader("Content-Disposition", `attachment; filename="${encodeURIComponent(result.attachment.fileName)}"`);
    return fs.createReadStream(result.diskPath).pipe(res);
  } catch (err) {
    return next(err);
  }
};

module.exports = { viewAttachment, downloadAttachment };
