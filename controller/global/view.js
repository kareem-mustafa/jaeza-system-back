const fs = require("fs");
const path = require("path");
const mongoose = require("mongoose");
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

/* ------------------------------ helpers ------------------------------ */
const getRequesterId = (req) => String(req.user._id || req.user.id);

/**
 * ✅ بثّ الملف للعميل **بمعالجة أخطاء**.
 *
 * ❌ ليه دي مهمة؟
 *    `fs.createReadStream(path).pipe(res)` لو حصل خطأ في القراءة
 *    (الملف اتمسح بعد ماHeaders اتبعت، خطأ I/O مؤقت، إلخ) الـstream
 *    بيطلّع 'error' من غير ما حد يسمعه. النتيجة:
 *      - الـstatus بيضل **200** (لأن الـheaders already اتبعت)
 *      - الـresponse **مش بيخلص** → الطلب يفضل Pending للأبد
 *      - من جهة الفرونت: الـspinner مش بيقف + مفيش حاجة بتظهر
 *
 * ✅ هنا من غيرها: لو Headers مبعوتة بنقفل الـresponse (على الأقل
 *    الطلب بيخلص والـUI بيعرف إن القراءة فشلت)، ولو_headers لسه
 *    مبعوتة بنرجع 404 برسالة واضحة.
 */
const streamFile = (res, diskPath) => {
  /**
   * ✅ نبعت `Content-Length` صراحةً.
   *
   * من غيرها الـresponse بيروح `Transfer-Encoding: chunked`، والمتصفح
   * لازم يستنى الـterminating chunk عشان يعتبر الرد "خلص". لو الرد
   * اتقفل بـabort (طلب اتلغى، timeout في الفرونت، المستخدم قفل التبويب)
   * من غير Terminator، كروم بيخلي الـsocket محجوز — والطلبات
   * الجاية لنفس الـhost بتقعد Pending لحد ما الـkeep-alive يخلص.
   * Firefox أبقى أرحم في السلوك ده.
   *
   * بـContent-Length والطول معروف، المتصفح بيعرف إن الرد خلص أول ما
   * يقرأ العدد ده، والـsocket بيتحرر على طول.
   */
  try {
    const { size } = fs.statSync(diskPath);
    if (!res.headersSent) res.setHeader("Content-Length", size);
  } catch {
    // لو الـstat فشل، هنكمل chunked عادي
  }

  const stream = fs.createReadStream(diskPath);

  stream.on("error", (err) => {
    console.error("[files] stream failed for", diskPath, "-", err.message);
    if (res.headersSent) {
      // ⚠️ Mesopot headers بالفعل — نكتفي بإنهاء الـresponse
      //    (مينفعش نغيّر الـstatus دلوقتي)
      res.end();
      return;
    }
    res.status(404).json({
      success: false,
      message: "الملف غير موجود على السيرفر",
    });
  });

  // لو الـclient قفل الاتصال، نوقف القراءة بدل ما نكمّل
  res.on("close", () => stream.destroy());

  return stream.pipe(res);
};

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
      return { error: "صيغة الـ ID غير صحيحة", status: 400 };
    }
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

  if (!url && !filename) return { error: "رابط الملف مطلوب", status: 400 };

  if (url) {
    const attachment = await Attachment.findOne({ url }).lean();
    if (attachment) {
      const allowed = await hasAccess(attachment.applicationId, user);
      if (!allowed)
        return { error: "غير مسموح لك بالوصول لهذا الملف", status: 403 };
      return buildAttachmentResult(attachment);
    }
  }

  const report = await findReportByPath(url || filename);
  if (report) {
    const allowed = await hasAccess(report.applicationId, user);
    if (!allowed)
      return { error: "غير مسموح لك بالوصول لهذا التقرير", status: 403 };
    return buildReportResult(report);
  }

  return { error: "الملف غير موجود", status: 404 };
};

/* ------------------------------ viewAttachment ------------------------------ */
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
    return streamFile(res, result.diskPath);
  } catch (err) {
    return next(err);
  }
};

/* ------------------------------ downloadAttachment ------------------------------ */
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
    return streamFile(res, result.diskPath);
  } catch (err) {
    return next(err);
  }
};

/* ------------------------------ viewReport ------------------------------ */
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
    return streamFile(res, result.diskPath);
  } catch (err) {
    return next(err);
  }
};

/* ------------------------------ downloadReport ------------------------------ */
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
    return streamFile(res, result.diskPath);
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