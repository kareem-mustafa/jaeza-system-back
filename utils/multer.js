const multer = require("multer");
const path = require("path");
const fs = require("fs");
const mongoose = require("mongoose");
const { fileTypeFromFile } = require("file-type");
const Award = require("../models/global/Award");
const { FILE_RULES } = require("../config/formRules");

// ───────── الإعدادات ─────────

const baseUploadsDir = path.join(__dirname, "../uploads");

const ALLOWED_AWARD_TYPES = ["scientificPublishing", "superiority", "encouraging", "appreciation"];

// مجلدات القطاعات لكل نوع جائزة
const AWARD_SUB_DIRS = {
  scientificPublishing: [],
  superiority: ["human", "general"],
  encouraging: ["human", "general"],
  appreciation: ["human", "general"],
};

const MIME_TO_EXT = {
  "application/pdf": ".pdf",
  "image/jpeg": ".jpg",
  "image/png": ".png",
};

const ALLOWED_MIME_TYPES = FILE_RULES.allowedMimeTypes;
const MAX_FILE_SIZE = FILE_RULES.maxFileSize;
const MAX_FILES_PER_REQUEST = 100;
const MAX_BASE_NAME_LENGTH = 150;
const PDF_HEADER_SCAN_BYTES = 1024;

const MSG = {
  INVALID_AWARD_TYPE: "نوع الجائزة غير صالح",
  UNSUPPORTED_FILE_TYPE: "نوع الملف غير مدعوم، مسموح فقط بـ PDF أو صور JPG/PNG",
  SIGNATURE_MISMATCH: "الملف المرفوع لا يطابق نوعه الحقيقي، تم رفضه لأسباب أمنية",
};

class UploadError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.name = "UploadError";
    this.status = status;
  }
}

// بنجهّز مجلدات الرفع وقت التشغيل (mkdir recursive مش بيفشل لو المجلد موجود)
for (const type of ALLOWED_AWARD_TYPES) {
  const dir = path.join(baseUploadsDir, type);
  fs.mkdirSync(dir, { recursive: true });
  for (const sub of AWARD_SUB_DIRS[type]) fs.mkdirSync(path.join(dir, sub), { recursive: true });
}

// ───────── Helpers ─────────

/** توحيد الهمزات والألف المقصورة عشان اختلاف الكتابة مايكسرش الـ mapping. */
const normalizeArabic = (text = "") =>
  String(text)
    .trim()
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/\s+/g, " ");

// بيحوّل مفاتيح عنوان عربي لشكل موحّد عشان نقارن بيه
const normalizeKeys = (map) =>
  Object.fromEntries(Object.entries(map).map(([title, value]) => [normalizeArabic(title), value]));

const PRIZE_TITLE_TO_AWARD_TYPE = normalizeKeys({
  "جائزة مساهمة تكليف النشر العلمى": "scientificPublishing",
  "جائزة الجامعة للتفوق": "superiority",
  "جائزة الجامعة التشجيعية": "encouraging",
  "جائزة الجامعة التقديرية": "appreciation",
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
 * بيصلّح اسم الملف العربي: multer بيقرا الاسم كـ latin1 فبنرجّعه UTF-8.
 * لو الاسم فيه حروف برا نطاق latin1 يبقى اتفك قبل كده.
 * @param {string} [name]
 * @returns {string}
 */
const decodeOriginalName = (name = "") => {
  if (/[^\u0000-\u00ff]/.test(name)) return name.normalize("NFC");
  const decoded = Buffer.from(name, "latin1").toString("utf8");
  return (decoded.includes("\uFFFD") ? name : decoded).normalize("NFC");
};

// ───────── نوع الجائزة والقطاع ─────────

/** نوع الجائزة + القطاع (general/human) من الـ awardId — بيحدد مجلد تخزين الملفات. */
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

// لو middleware قبل multer حدد النوع والقطاع (req._resolvedAwardType) بنستخدمهم من غير query.
// غير كده بنحفظ الـ promise على الـ req عشان الملفات المتعددة في نفس الطلب تشارك query واحد
// (ملاحظة: حقل awardId لازم يتبعت قبل الملفات في الـ multipart)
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

// مجلد القطاع للجائزة (فاضي لو الجائزة مالها قطاعات)
const sectorDirFor = (awardType, req) =>
  AWARD_SUB_DIRS[awardType]?.length && req._resolvedSector ? req._resolvedSector : "";

// ───────── التخزين ─────────

// بيشيل الرموز الخطيرة بس ويحافظ على الاسم الأصلي (عربي)
const sanitizeUploadBaseName = (name) =>
  name
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, "")
    .replace(/^\.+/, "")
    .trim()
    .slice(0, MAX_BASE_NAME_LENGTH);

// لو الاسم موجود بيضيف (1)، (2)، ... قبل الامتداد
const resolveUniqueName = async (dir, base, ext) => {
  if (!dir) return `${base}${ext}`;

  for (let counter = 0; ; counter += 1) {
    const candidate = counter ? `${base}(${counter})${ext}` : `${base}${ext}`;
    if (!(await fileExists(path.join(dir, candidate)))) return candidate;
  }
};

const buildStoredName = (file, dir) => {
  // الاسم المفكوك (عربي سليم) لو موجود، وإلا فكّه هنا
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
      if (!ALLOWED_AWARD_TYPES.includes(awardType)) return cb(new UploadError(MSG.INVALID_AWARD_TYPE));

      const targetDir = path.join(baseUploadsDir, awardType, sectorDirFor(awardType, req));

      // المجلد واحد لكل ملفات الطلب، فبنتأكد منه مرة واحدة
      if (req._currentUploadDir !== targetDir) {
        await fs.promises.mkdir(targetDir, { recursive: true });
        req._currentUploadDir = targetDir; // بيستخدمه filename عشان يتأكد من تفرّد الاسم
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
  if (!ALLOWED_MIME_TYPES.includes(file.mimetype)) return cb(new UploadError(MSG.UNSUPPORTED_FILE_TYPE));

  // بنصلّح الاسم مرة واحدة هنا، وأي كود بعد كده (controller / Attachment) بياخد العربي سليم
  const decoded = decodeOriginalName(file.originalname);
  file.originalname = decoded;
  file.decodedName = decoded;

  cb(null, true);
};

const upload = multer({
  storage,
  fileFilter,
  limits: { fileSize: MAX_FILE_SIZE, files: MAX_FILES_PER_REQUEST },
});

// ───────── التحقق من محتوى الملف ─────────

// fileType مش بيتعرف على بعض الـ PDF، فبندوّر على %PDF- في أول الملف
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

// أي ملف مش مطابق لنوعه الحقيقي بيرفض الطلب كله ويمسح كل الملفات
const verifyUploadedFiles = async (req, res, next) => {
  const files = collectFiles(req);
  try {
    const results = await Promise.all(files.map((file) => verifyFileSignature(file.path, file.mimetype)));
    if (results.every(Boolean)) return next();

    await removeFiles(files);
    return res.status(400).json({ success: false, message: MSG.SIGNATURE_MISMATCH });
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