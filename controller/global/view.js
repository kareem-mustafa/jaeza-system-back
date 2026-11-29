const fs = require("fs");
const path = require("path");
const mongoose = require("mongoose");
const { GLOBAL_ERRORS } = require("../../config/formRules");
const Attachment = require("../../models/global/Attachment");
const Report = require("../../models/global/Report");
const { findApplicationById } = require("../../utils/applicationModels");
const { resolveExistingUploadPath } = require("../../utils/files");
const {
  reportDiskPath,
  normalizeReportPath,
  escapeRegExp,
} = require("../../models/global/Report");

const fsp = fs.promises;

/*
 * بيبث الملف للعميل مع معالجة أخطاء القراءة:
 * - Content-Length بيتبعت صراحةً، فالمتصفح يعرف إن الرد خلص والـsocket يتحرر
 *   حتى لو الطلب اتلغى (من غيرها بيروح chunked وكروم ممكن يفضل Pending).
 * - لو القراءة فشلت بعد إرسال الـheaders بنقفل الرد، وقبلها بنرجع 404.
 */
const streamFile = (res, diskPath, size) => {
  res.setHeader("Content-Length", size);

  const stream = fs.createReadStream(diskPath);

  stream.on("error", (err) => {
    console.error("[files] stream failed for", diskPath, "-", err.message);
    if (res.headersSent) {
      res.end();
      return;
    }
    res.status(404).json({ success: false, code: "FILE_NOT_FOUND", ...GLOBAL_ERRORS.FILE_NOT_FOUND });
  });

  // لو العميل قفل الاتصال نوقف القراءة
  res.on("close", () => stream.destroy());

  return stream.pipe(res);
};

const hasAccess = async (applicationId, user) => {
  const requesterId = String(user._id || user.id);
  const role = user.role;

  if (role === "admin" || role === "supervisor") return true;

  const application = await findApplicationById(applicationId, "applicantId judgmentIds");

  // الطلب المرتبط مش موجود (سجل ناقص) → الوصول مرفوض
  if (!application) {
    console.warn(
      "view hasAccess: application not found",
      "appId=" + String(applicationId),
    );
    return false;
  }

  if (String(application.applicantId) === requesterId) return true;
  if (role === "judge") {
    return (application.judgmentIds || []).some(
      (j) => String(j) === requesterId,
    );
  }
  return false;
};

// stat بدل access عشان الحجم يتستخدم في Content-Length من غير استدعاء تاني
const buildAttachmentResult = async (attachment) => {
  const diskPath = await resolveExistingUploadPath(attachment.url);
  if (!diskPath) return { code: "FILE_NOT_FOUND", status: 404 };
  let size;
  try {
    ({ size } = await fsp.stat(diskPath));
  } catch {
    return { code: "FILE_NOT_FOUND", status: 404 };
  }
  return {
    diskPath,
    size,
    mimeType: attachment.mimeType,
    fileName: attachment.fileName,
  };
};

const buildReportResult = async (report) => {
  const diskPath = reportDiskPath(report.filename);
  let size;
  try {
    ({ size } = await fsp.stat(diskPath));
  } catch {
    return { code: "REPORT_FILE_NOT_FOUND", status: 404 };
  }
  return {
    diskPath,
    size,
    mimeType: "application/pdf",
    fileName: path.basename(diskPath),
  };
};

const findReportByPath = async (rawPath) => {
  const normalized = normalizeReportPath(rawPath).replace(/^\/+/, "");
  const basename = path.basename(normalized);
  return Report.findOne({
    $or: [
      { filename: normalized },
      { filename: { $regex: new RegExp(`${escapeRegExp(basename)}$`) } },
    ],
  }).lean();
};

const resolveFile = async ({ id, url, filename }, user) => {
  if (id) {
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return { code: "INVALID_ID", status: 400 };
    }

    // الـID ممكن يكون مرفق أو تقرير، فبنبحث في الاتنين مع بعض
    const [attachment, report] = await Promise.all([
      Attachment.findById(id).lean(),
      Report.findById(id).lean(),
    ]);

    if (attachment) {
      const allowed = await hasAccess(attachment.applicationId, user);
      if (!allowed)
        return { code: "FILE_FORBIDDEN", status: 403 };
      return await buildAttachmentResult(attachment);
    }

    if (report) {
      const allowed = await hasAccess(report.applicationId, user);
      if (!allowed)
        return { code: "REPORT_FORBIDDEN", status: 403 };
      return await buildReportResult(report);
    }

    return { code: "FILE_NOT_FOUND", status: 404 };
  }

  if (!url && !filename) return { code: "FILE_URL_REQUIRED", status: 400 };

  const [attachment, report] = await Promise.all([
    url ? Attachment.findOne({ url }).lean() : null,
    findReportByPath(url || filename),
  ]);

  if (attachment) {
    const allowed = await hasAccess(attachment.applicationId, user);
    if (!allowed)
      return { code: "FILE_FORBIDDEN", status: 403 };
    return await buildAttachmentResult(attachment);
  }

  if (report) {
    const allowed = await hasAccess(report.applicationId, user);
    if (!allowed)
      return { code: "REPORT_FORBIDDEN", status: 403 };
    return buildReportResult(report);
  }

  return { code: "FILE_NOT_FOUND", status: 404 };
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
    if (result.code) {
      return res.status(result.status).json({ success: false, code: result.code, ...GLOBAL_ERRORS[result.code] });
    }
    res.setHeader("Content-Type", result.mimeType);
    res.setHeader(
      "Content-Disposition",
      `inline; filename="${encodeURIComponent(result.fileName)}"`,
    );
    return streamFile(res, result.diskPath, result.size);
  } catch (error) {
    return next(error);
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
    if (result.code) {
      return res.status(result.status).json({ success: false, code: result.code, ...GLOBAL_ERRORS[result.code] });
    }
    res.setHeader("Content-Type", result.mimeType);
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${encodeURIComponent(result.fileName)}"`,
    );
    return streamFile(res, result.diskPath, result.size);
  } catch (error) {
    return next(error);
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
    if (result.code) {
      return res.status(result.status).json({ success: false, code: result.code, ...GLOBAL_ERRORS[result.code] });
    }
    res.setHeader("Content-Type", result.mimeType);
    res.setHeader(
      "Content-Disposition",
      `inline; filename="${encodeURIComponent(result.fileName)}"`,
    );
    return streamFile(res, result.diskPath, result.size);
  } catch (error) {
    return next(error);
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
    if (result.code) {
      return res.status(result.status).json({ success: false, code: result.code, ...GLOBAL_ERRORS[result.code] });
    }
    res.setHeader("Content-Type", result.mimeType);
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${encodeURIComponent(result.fileName)}"`,
    );
    return streamFile(res, result.diskPath, result.size);
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  viewAttachment,
  downloadAttachment,
  viewReport,
  downloadReport,
};