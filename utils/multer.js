const multer = require("multer");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const mongoose = require("mongoose");
const { fileTypeFromFile } = require("file-type");
const Award = require("../models/global/Award");

const baseUploadsDir = path.join(__dirname, "../uploads");

const ALLOWED_AWARD_TYPES = [
  "scientificPublishing",
  "superiority",
  "encouraging",
  "appreciation",
];

const AWARD_SUB_DIRS = {
  scientificPublishing: [],
  superiority: ["human", "general"],
  encouraging: ["human", "general"],
  appreciation: ["human", "general"],
};

ALLOWED_AWARD_TYPES.forEach((type) => {
  const dir = path.join(baseUploadsDir, type);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  (AWARD_SUB_DIRS[type] || []).forEach((sub) => {
    const subDir = path.join(dir, sub);
    if (!fs.existsSync(subDir)) fs.mkdirSync(subDir, { recursive: true });
  });
});

/** توحيد الهمزات والألف المقصورة عشان اختلاف الكتابة مايكسرش الـmapping. */
const normalizeArabic = (text = "") =>
  String(text)
    .trim()
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/\s+/g, " ");

const PRIZE_TITLE_TO_AWARD_TYPE = Object.fromEntries(
  Object.entries({
    "جائزة مساهمة تكليف النشر العلمى": "scientificPublishing",
    "جائزة الجامعة للتفوق": "superiority",
    "جائزة الجامعة التشجيعية": "encouraging",
    "جائزة الجامعة التقديرية": "appreciation",
  }).map(([title, type]) => [normalizeArabic(title), type]),
);

const MIME_TO_EXT = {
  "application/pdf": ".pdf",
  "image/jpeg": ".jpg",
  "image/png": ".png",
};

const ALLOWED_MIME_TYPES = Object.keys(MIME_TO_EXT);
const MAX_FILE_SIZE = 100 * 1024 * 1024;
const MAX_FILES_PER_REQUEST = 100;
const PDF_HEADER_SCAN_BYTES = 1024;

class UploadError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.name = "UploadError";
    this.status = status;
  }
}

/**
 * @param {string} [name]
 * @returns {string}
 */
const decodeOriginalName = (name = "") => {
  if (/[^\u0000-\u00ff]/.test(name)) return name.normalize("NFC");
  const decoded = Buffer.from(name, "latin1").toString("utf8");
  return (decoded.includes("\uFFFD") ? name : decoded).normalize("NFC");
};

// الفئة → مجلد القطاع (general/human)
const SECTOR_BY_CATEGORY = Object.fromEntries(
  Object.entries({
    "العلوم والبحث العلمى التطبيقى": "general",
    "العلوم الإنسانية والتربوية والتجارية": "human",
  }).map(([title, sector]) => [normalizeArabic(title), sector]),
);

/* نوع الجائزة + القطاع (general/human) من الـawardId — بيحدد مجلد تخزين الملفات */
const resolveAwardUploadMeta = async (awardId) => {
  if (!awardId || !mongoose.isValidObjectId(awardId)) return null;
  const award = await Award.findById(awardId)
    .populate("type", "title")
    .populate("category", "title");
  if (!award || !award.type) return null;
  return {
    awardType:
      PRIZE_TITLE_TO_AWARD_TYPE[normalizeArabic(award.type.title)] || null,
    sector: award.category
      ? SECTOR_BY_CATEGORY[normalizeArabic(award.category.title)] || null
      : null,
  };
};

const resolveAwardTypeFromAwardId = async (awardId) => {
  const meta = await resolveAwardUploadMeta(awardId);
  return meta?.awardType ?? null;
};

// مجلد القطاع للجائزة (فاضي لو الجائزة مالها قطاعات)
const sectorDirFor = (awardType, req) =>
  (AWARD_SUB_DIRS[awardType] || []).length && req._resolvedSector
    ? req._resolvedSector
    : "";

const storage = multer.diskStorage({
  destination: async (req, file, cb) => {
    try {
      let awardType = req.params.awardType;
      if (!awardType) {
        if (req._resolvedAwardType === undefined) {
          const meta = await resolveAwardUploadMeta(req.body?.awardId);
          req._resolvedAwardType = meta?.awardType ?? null;
          req._resolvedSector = meta?.sector ?? null;
        }
        awardType = req._resolvedAwardType;
      }
      if (!ALLOWED_AWARD_TYPES.includes(awardType)) {
        return cb(new UploadError("نوع الجائزة غير صالح"));
      }
      const targetDir = path.join(
        baseUploadsDir,
        awardType,
        sectorDirFor(awardType, req),
      );
      await fs.promises.mkdir(targetDir, { recursive: true });
      req._currentUploadDir = targetDir; // مهم للـ uniqueness في filename
      cb(null, targetDir);
    } catch (err) {
      cb(err);
    }
  },

  filename: (req, file, cb) => {
    // استخدم الاسم المفكوك (عربي سليم) لو موجود، وإلا فكّه هنا
    const originalName = file.decodedName || decodeOriginalName(file.originalname);

    const ext =
      MIME_TO_EXT[file.mimetype] ||
      path.extname(originalName) ||
      path.extname(file.originalname) ||
      "";

    // الحفاظ على الاسم الأصلي (عربي) زي ما هو
    let base = path.basename(originalName, path.extname(originalName));

    // إزالة الرموز الخطيرة فقط
    base = base
      .replace(/[<>:"/\\|?*\x00-\x1F]/g, "")
      .replace(/^\.+/, "")
      .trim()
      .slice(0, 150);

    if (!base) base = "file";

    const dir = req._currentUploadDir;
    let candidate = `${base}${ext}`;
    let counter = 1;

    while (dir && fs.existsSync(path.join(dir, candidate))) {
      candidate = `${base}(${counter})${ext}`;
      counter++;
    }

    cb(null, candidate);
  },
});

const fileFilter = (req, file, cb) => {
  if (!ALLOWED_MIME_TYPES.includes(file.mimetype)) {
    return cb(
      new UploadError("نوع الملف غير مدعوم، مسموح فقط بـ PDF أو صور JPG/PNG"),
    );
  }

  // صلّح الاسم مرة واحدة هنا، وأي كود بعد كده (controller / Attachment) هياخد العربي سليم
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

const hasPdfHeader = async (filePath) => {
  const handle = await fs.promises.open(filePath, "r");
  try {
    const { buffer, bytesRead } = await handle.read(
      Buffer.alloc(PDF_HEADER_SCAN_BYTES),
      0,
      PDF_HEADER_SCAN_BYTES,
      0,
    );
    return buffer.subarray(0, bytesRead).includes("%PDF-");
  } finally {
    await handle.close();
  }
};

const verifyFileSignature = async (filePath, declaredMimeType) => {
  const detected = await fileTypeFromFile(filePath);
  if (!detected) {
    return declaredMimeType === "application/pdf" && (await hasPdfHeader(filePath));
  }
  return (
    ALLOWED_MIME_TYPES.includes(detected.mime) &&
    detected.mime === declaredMimeType
  );
};

const collectFiles = (req) => {
  if (req.files) {
    return Array.isArray(req.files) ? req.files : Object.values(req.files).flat();
  }
  return req.file ? [req.file] : [];
};

const removeFiles = (files) =>
  Promise.all(files.map((f) => fs.promises.unlink(f.path).catch(() => {})));

const verifyUploadedFiles = async (req, res, next) => {
  const files = collectFiles(req);
  try {
    for (const file of files) {
      const isValid = await verifyFileSignature(file.path, file.mimetype);
      if (!isValid) {
        await removeFiles(files);
        return res.status(400).json({
          success: false,
          message: "الملف المرفوع لا يطابق نوعه الحقيقي، تم رفضه لأسباب أمنية",
        });
      }
    }
    next();
  } catch (err) {
    await removeFiles(files);
    next(err);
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