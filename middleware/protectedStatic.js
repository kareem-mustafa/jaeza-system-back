// بث ملفات /uploads و /generated-files بعد المصادقة وفحص الصلاحية.
// بديل express.static المفتوح — كل ملف بيتطلب توكن، وبتحصل فحص وصول
// بنفس قواعد controller/global/view.js (المالك / محكّم معيّن / الإدارة).
const fs = require("fs");
const path = require("path");
const auth = require("./auth");
const { GLOBAL_ERRORS } = require("../config/formRules");
const Attachment = require("../models/global/Attachment");
const Report = require("../models/global/Report");
const { findApplicationById } = require("../utils/applicationModels");
const { resolveExistingUploadPath } = require("../utils/files");
const {
  reportDiskPath,
  normalizeReportPath,
  escapeRegExp,
} = require("../models/global/Report");

const fsp = fs.promises;

const safeDecode = (value) => {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
};

const isPrivileged = (role) => role === "admin" || role === "supervisor";

// نفس قواعد الوصول في view.js: الإدارة أو مالك الطلب أو محكّم معيّن
const hasAccess = async (applicationId, user) => {
  if (!applicationId) return false;
  const requesterId = String(user._id || user.id);
  const role = user.role;

  if (isPrivileged(role)) return true;

  const application = await findApplicationById(applicationId, "applicantId judgmentIds");
  if (!application) return false;
  if (String(application.applicantId) === requesterId) return true;
  if (role === "judge") {
    return (application.judgmentIds || []).some((j) => String(j) === requesterId);
  }
  return false;
};

// resolved: { diskPath, applicationId } أو { code, status }
const resolveUploads = async (requestPath) => {
  const rel = safeDecode(requestPath).replace(/\\/g, "/");
  if (rel.includes("..")) return { code: "INVALID_DATA", status: 400 };
  const url = ("/uploads" + rel).replace(/\/+/g, "/");
  // المسار الوارد مفكوك الترميز، بينما بعض السجلات تحفظ الـurl مُرمّزًا (بعد
  // إعادة تسمية الملفات باسم عربي) — لذلك نبحث بالصورتين حتى يفتح الملف دائمًا.
  const encodedUrl = encodeURI(url);
  const basename = path.basename(url);
  const encodedBasename = encodeURI(basename);

  const attachment =
    (await Attachment.findOne({ url: { $in: [url, encodedUrl] } }).lean()) ||
    (await Attachment.findOne({
      url: { $regex: `(${escapeRegExp(basename)}|${escapeRegExp(encodedBasename)})$` },
    }).lean());

  if (!attachment) return { code: "FILE_NOT_FOUND", status: 404 };

  let diskPath;
  try {
    diskPath = await resolveExistingUploadPath(attachment.url || url);
  } catch {
    return { code: "FILE_NOT_FOUND", status: 404 };
  }
  if (!diskPath) return { code: "FILE_NOT_FOUND", status: 404 };
  return { diskPath, applicationId: attachment.applicationId };
};

const resolveGeneratedFiles = async (requestPath) => {
  const rel = safeDecode(requestPath).replace(/\\/g, "/").replace(/^\/+/, "");
  if (rel.includes("..")) return { code: "INVALID_DATA", status: 400 };
  const basename = path.basename(rel);

  const report = await Report.findOne({
    $or: [
      { filename: normalizeReportPath(rel) },
      { filename: { $regex: `${escapeRegExp(basename)}$` } },
    ],
  }).lean();

  if (!report) return { code: "REPORT_FILE_NOT_FOUND", status: 404 };

  const diskPath = reportDiskPath(report.filename);
  return { diskPath, applicationId: report.applicationId };
};

const RESOLVERS = { uploads: resolveUploads, "generated-files": resolveGeneratedFiles };

const protectedStatic = (mount) => async (req, res, next) => {
  try {
    const resolved = await RESOLVERS[mount](req.path);
    if (resolved.code) {
      return res.status(resolved.status).json({ success: false, code: resolved.code, ...GLOBAL_ERRORS[resolved.code] });
    }

    if (!(await hasAccess(resolved.applicationId, req.user))) {
      return res.status(403).json({ success: false, code: "FILE_FORBIDDEN", ...GLOBAL_ERRORS.FILE_FORBIDDEN });
    }

    let stat;
    try {
      stat = await fsp.stat(resolved.diskPath);
    } catch {
      return res.status(404).json({ success: false, code: "FILE_NOT_FOUND", ...GLOBAL_ERRORS.FILE_NOT_FOUND });
    }
    if (!stat.isFile()) {
      return res.status(404).json({ success: false, code: "FILE_NOT_FOUND", ...GLOBAL_ERRORS.FILE_NOT_FOUND });
    }

    res.setHeader("Content-Length", stat.size);
    res.type(path.extname(resolved.diskPath) || "bin");
    res.setHeader(
      "Content-Disposition",
      `inline; filename="${encodeURIComponent(path.basename(resolved.diskPath))}"`,
    );

    const stream = fs.createReadStream(resolved.diskPath);
    res.on("close", () => stream.destroy());
    stream.on("error", (err) => {
      console.error("[protected-static] stream failed:", resolved.diskPath, "-", err.message);
      if (res.headersSent) {
        res.end();
        return;
      }
      res.status(404).json({ success: false, code: "FILE_NOT_FOUND", ...GLOBAL_ERRORS.FILE_NOT_FOUND });
    });
    return stream.pipe(res);
  } catch (err) {
    return next(err);
  }
};

const mountProtectedStatic = (app) => {
  for (const mount of Object.keys(RESOLVERS)) {
    app.use(`/${mount}`, auth, protectedStatic(mount));
  }
};

module.exports = { protectedStatic, mountProtectedStatic };
