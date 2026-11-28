const multer = require("multer");
const path = require("path");
const fs = require("fs");
const mongoose = require("mongoose");
const { fileTypeFromFile } = require("file-type");
const Award = require("../../../models/global/Award");
const { GLOBAL_ERRORS } = require("../../../errors/superiority/human");

// قواعد الملفات (نفس القيم الحرفية من المصدر المشترك)
const FILE_RULES = {
  maxFileSize: 100 * 1024 * 1024,
  maxFileSizeMb: 100,
  allowedMimeTypes: ["application/pdf", "image/jpeg", "image/png"],
  allowedExtensions: [".pdf", ".jpg", ".jpeg", ".png"],
  hint: `يُرجى رفع الملفات بصيغة PDF أو صورة JPG/PNG، بحد أقصى 100 ميجابايت.`,
};

// ───────── الإعدادات ─────────

// مجلد الرفع الجذري المشترك (uploads/superiority/human) — لا مجلد خاص داخل utils.
const baseUploadsDir = path.join(__dirname, "../../../uploads");

const ALLOWED_AWARD_TYPES = ["superiority"];

// مجلدات القطاعات لكل نوع جائزة
const AWARD_SUB_DIRS = {
  superiority: ["human"],
};

const MIME_TO_EXT = {
  "application/pdf": ".pdf",
  "image/jpeg": ".jpg",
  "image/png": ".png",
};

const ALLOWED_MIME_TYPES = FILE_RULES.allowedMimeTypes;
const MAX_FILE_SIZE = FILE_RULES.maxFileSize;
// لا حدّ لعدد الملفات المرفوعة في الطلب الواحد (قرار المالك: بلا حد أقصى للعدد).
const MAX_BASE_NAME_LENGTH = 150;
const PDF_HEADER_SCAN_BYTES = 1024;

class UploadError extends Error {
  constructor(code, status = 400) {
    super(GLOBAL_ERRORS[code]?.message || code);
    this.name = "UploadError";
    this.code = code;
    this.status = status;
  }
}

// نجهّز مجلدات الرفع وقت التشغيل (mkdir recursive لا يفشل إذا كان المجلد موجودًا)
for (const type of ALLOWED_AWARD_TYPES) {
  const dir = path.join(baseUploadsDir, type);
  fs.mkdirSync(dir, { recursive: true });
  for (const sub of AWARD_SUB_DIRS[type]) fs.mkdirSync(path.join(dir, sub), { recursive: true });
}

// ───────── Helpers ─────────

/** توحيد الهمزات والألف المقصورة حتى لا يؤدي اختلاف الكتابة إلى تعطيل الـmapping. */
const normalizeArabic = (text = "") =>
  String(text)
    .trim()
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/\s+/g, " ");

// يحوّل مفاتيح العنوان العربي إلى شكل موحّد للمقارنة به
const normalizeKeys = (map) =>
  Object.fromEntries(Object.entries(map).map(([title, value]) => [normalizeArabic(title), value]));

const PRIZE_TITLE_TO_AWARD_TYPE = normalizeKeys({
  "جائزة الجامعة للتفوق": "superiority",
});

// الفئة → مجلد القطاع (general/human)
const SECTOR_BY_CATEGORY = normalizeKeys({
  "العلوم والبحث العلمى التطبيقى": "general",
  "العلوم الإنسانية والتربوية والتجارية": "human",
});

const fileExists = (filePath) =>
  fs.promises.access(filePath).then(
    () => true,
    () => false,
  );

/**
 * يصحّح اسم الملف العربي: يقرأ multer الاسم كـlatin1 فنعيده UTF-8.
 * إذا كان الاسم يحتوي حروفًا خارج نطاق latin1 فقد فُكّ ترميزه قبل ذلك.
 * @param {string} [name]
 * @returns {string}
 */
const decodeOriginalName = (name = "") => {
  if (/[^\u0000-\u00ff]/.test(name)) return name.normalize("NFC");
  const decoded = Buffer.from(name, "latin1").toString("utf8");
  return (decoded.includes("\uFFFD") ? name : decoded).normalize("NFC");
};

// ───────── نوع الجائزة والقطاع ─────────

/** نوع الجائزة + القطاع (general/human) من الـawardId — يحدد مجلد تخزين الملفات. */
const resolveAwardUploadMeta = async (awardId) => {
  if (!awardId || !mongoose.isValidObjectId(awardId)) return null;

  const award = await Award.findById(awardId)
    .select("type category")
    .populate("type", "title")
    .populate("category", "title")
    .lean();
  if (!award?.type) return null;

  return {
    awardType: PRIZE_TITLE_TO_AWARD_TYPE[normalizeArabic(award.type.title)] || null,
    sector: award.category ? SECTOR_BY_CATEGORY[normalizeArabic(award.category.title)] || null : null,
  };
};

const resolveAwardTypeFromAwardId = async (awardId) => (await resolveAwardUploadMeta(awardId))?.awardType ?? null;

// إذا حدّد middleware قبل multer النوع والقطاع (req._resolvedAwardType) نستخدمهما بدون query.
// غير ذلك نحفظ الـpromise على الـreq لكي تشارك الملفات المتعددة في الطلب نفسه الـquery نفسه
// (ملاحظة: يجب إرسال حقل awardId قبل الملفات في الـmultipart)
const getAwardMeta = (req) => {
  if (req._resolvedAwardType !== undefined) {
    return { awardType: req._resolvedAwardType, sector: req._resolvedSector ?? null };
  }
  req._awardMetaPromise ??= resolveAwardUploadMeta(req.body?.awardId).then((meta) => {
    req._resolvedAwardType = meta?.awardType ?? null;
    req._resolvedSector = meta?.sector ?? null;
    return meta;
  });
  return req._awardMetaPromise;
};

// مجلد القطاع للجائزة (فارغ إذا لم يكن للجائزة قطاعات)
const sectorDirFor = (awardType, req) =>
  AWARD_SUB_DIRS[awardType]?.length && req._resolvedSector ? req._resolvedSector : "";

// ───────── التخزين ─────────

// بيشيل الرموز الخطيرة فقط ويحافظ على الاسم الأصلي (عربي)
const sanitizeUploadBaseName = (name) =>
  name
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, "")
    .replace(/^\.+/, "")
    .trim()
    .slice(0, MAX_BASE_NAME_LENGTH);

// إذا كان الاسم موجودًا يضيف (1)، (2)، ... قبل الامتداد
const resolveUniqueName = async (dir, base, ext) => {
  if (!dir) return `${base}${ext}`;

  for (let counter = 0; ; counter += 1) {
    const candidate = counter ? `${base}(${counter})${ext}` : `${base}${ext}`;
    if (!(await fileExists(path.join(dir, candidate)))) return candidate;
  }
};

const buildStoredName = (file, dir) => {
  // الاسم المفكوك (عربي سليم) إن وُجد، وإلّا فُكّ ترميزه هنا
  const originalName = file.decodedName || decodeOriginalName(file.originalname);
  const originalExt = path.extname(originalName);

  const ext = MIME_TO_EXT[file.mimetype] || originalExt || path.extname(file.originalname) || "";
  const base = sanitizeUploadBaseName(path.basename(originalName, originalExt)) || "file";

  return resolveUniqueName(dir, base, ext);
};

const storage = multer.diskStorage({
  destination: async (req, file, cb) => {
    try {
      const awardType = req.params.awardType || (await getAwardMeta(req))?.awardType;
      if (!ALLOWED_AWARD_TYPES.includes(awardType)) return cb(new UploadError("AWARD_TYPE_INVALID"));

      const targetDir = path.join(baseUploadsDir, awardType, sectorDirFor(awardType, req));

      // المجلد واحد لكل ملفات الطلب، فنتحقق منه مرة واحدة
      if (req._currentUploadDir !== targetDir) {
        await fs.promises.mkdir(targetDir, { recursive: true });
        req._currentUploadDir = targetDir; // يستخدمه filename للتأكد من تفرّد الاسم
      }
      cb(null, targetDir);
    } catch (err) {
      cb(err);
    }
  },

  filename: async (req, file, cb) => {
    try {
      cb(null, await buildStoredName(file, req._currentUploadDir));
    } catch (err) {
      cb(err);
    }
  },
});

const fileFilter = (req, file, cb) => {
  if (!ALLOWED_MIME_TYPES.includes(file.mimetype)) return cb(new UploadError("FILE_TYPE_UNSUPPORTED"));

  // نصحّح الاسم مرة واحدة هنا، وتأخذ أي شيفرة بعد ذلك (controller / Attachment) العربي سليمًا
  const decoded = decodeOriginalName(file.originalname);
  file.originalname = decoded;
  file.decodedName = decoded;

  cb(null, true);
};

const upload = multer({
  storage,
  fileFilter,
  limits: { fileSize: MAX_FILE_SIZE },
});

// ───────── التحقق من محتوى الملف ─────────

// لا يتعرف fileType على بعض الـPDF، لذا نبحث عن %PDF- في أول الملف
const hasPdfHeader = async (filePath) => {
  const handle = await fs.promises.open(filePath, "r");
  try {
    const { buffer, bytesRead } = await handle.read(Buffer.alloc(PDF_HEADER_SCAN_BYTES), 0, PDF_HEADER_SCAN_BYTES, 0);
    return buffer.subarray(0, bytesRead).includes("%PDF-");
  } finally {
    await handle.close();
  }
};

const verifyFileSignature = async (filePath, declaredMimeType) => {
  const detected = await fileTypeFromFile(filePath);
  if (!detected) return declaredMimeType === "application/pdf" && (await hasPdfHeader(filePath));
  return ALLOWED_MIME_TYPES.includes(detected.mime) && detected.mime === declaredMimeType;
};

const collectFiles = (req) => {
  if (req.files) return Array.isArray(req.files) ? req.files : Object.values(req.files).flat();
  return req.file ? [req.file] : [];
};

const removeFiles = (files) => Promise.all(files.map((f) => fs.promises.unlink(f.path).catch(() => {})));

// أي ملف غير مطابق لنوعه الحقيقي يُرفض به الطلب كله وتُحذف كل الملفات
const verifyUploadedFiles = async (req, res, next) => {
  const files = collectFiles(req);
  try {
    const results = await Promise.all(files.map((file) => verifyFileSignature(file.path, file.mimetype)));
    if (results.every(Boolean)) return next();

    await removeFiles(files);
    return res.status(400).json({ success: false, code: "FILE_SIGNATURE_MISMATCH", ...GLOBAL_ERRORS.FILE_SIGNATURE_MISMATCH });
  } catch (err) {
    await removeFiles(files);
    return next(err);
  }
};

module.exports = {
  upload,
  verifyUploadedFiles,
  resolveAwardTypeFromAwardId,
  resolveAwardUploadMeta,
  sectorDirFor,
  decodeOriginalName,
  UploadError,
  baseUploadsDir,
  MAX_FILE_SIZE,
};