const multer = require("multer");
const path = require("path");
const fs = require("fs");
const mongoose = require("mongoose");
const { fileTypeFromFile } = require("file-type");
const Award = require("../models/global/Award");
const { FILE_RULES, GLOBAL_ERRORS } = require("../config/formRules");

const baseUploadsDir = path.join(__dirname, "../uploads");

const ALLOWED_AWARD_TYPES = ["scientificPublishing", "superiority", "encouraging", "appreciation"];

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
  "image/webp": ".webp",
  "image/webp": ".webp",
};

const ALLOWED_MIME_TYPES = FILE_RULES.allowedMimeTypes;
const MAX_FILE_SIZE = FILE_RULES.maxFileSize;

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

for (const type of ALLOWED_AWARD_TYPES) {
  const dir = path.join(baseUploadsDir, type);
  fs.mkdirSync(dir, { recursive: true });
  for (const sub of AWARD_SUB_DIRS[type]) fs.mkdirSync(path.join(dir, sub), { recursive: true });
}

const normalizeArabic = (text = "") =>
  String(text)
    .trim()
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/\s+/g, " ");

const normalizeKeys = (map) =>
  Object.fromEntries(Object.entries(map).map(([title, value]) => [normalizeArabic(title), value]));

const PRIZE_TITLE_TO_AWARD_TYPE = normalizeKeys({
  "جائزة مساهمة تكليف النشر العلمى": "scientificPublishing",
  "جائزة الجامعة للتفوق": "superiority",
  "جائزة الجامعة التشجيعية": "encouraging",
  "جائزة الجامعة التقديرية": "appreciation",
});

const SECTOR_BY_CATEGORY = normalizeKeys({
  "العلوم (علوم اساسية وهندسية - علوم زراعية وبيطرية - علوم طبية)": "general",
  "العلوم الإنسانية والتربوية والتجارية": "human",
});

const fileExists = (filePath) =>
  fs.promises.access(filePath).then(
    () => true,
    () => false,
  );

const decodeOriginalName = (name = "") => {
  if (/[^\u0000-\u00ff]/.test(name)) return name.normalize("NFC");
  const decoded = Buffer.from(name, "latin1").toString("utf8");
  return (decoded.includes("\uFFFD") ? name : decoded).normalize("NFC");
};

// اشتقاق ميتا الرفع من مستند جائزة مُعبّأ أصلًا (type/category بعناوينهما)
// — يمنع جلب الجائزة مرتين في نفس الطلب (حالة + ميتا رفع).
const awardUploadMetaFromAward = (award) => {
  if (!award?.type) return null;
  return {
    awardType: PRIZE_TITLE_TO_AWARD_TYPE[normalizeArabic(award.type.title)] || null,
    sector: award.category ? SECTOR_BY_CATEGORY[normalizeArabic(award.category.title)] || null : null,
  };
};

const resolveAwardUploadMeta = async (awardId) => {
  if (!awardId || !mongoose.isValidObjectId(awardId)) return null;

  const award = await Award.findById(awardId)
    .select("type category")
    .populate("type", "title")
    .populate("category", "title")
    .lean();
  return awardUploadMetaFromAward(award);
};

const resolveAwardTypeFromAwardId = async (awardId) => (await resolveAwardUploadMeta(awardId))?.awardType ?? null;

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

const sectorDirFor = (awardType, req) =>
  AWARD_SUB_DIRS[awardType]?.length && req._resolvedSector ? req._resolvedSector : "";

const sanitizeUploadBaseName = (name) =>
  name
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, "")
    .replace(/^\.+/, "")
    .trim()
    .slice(0, MAX_BASE_NAME_LENGTH);

const buildStoredName = async (file, dir, reserved = null) => {
  const originalName = file.decodedName || decodeOriginalName(file.originalname);
  const originalExt = path.extname(originalName);
  const ext = MIME_TO_EXT[file.mimetype] || originalExt || path.extname(file.originalname) || "";
  const base = sanitizeUploadBaseName(path.basename(originalName, originalExt)) || "file";
  if (!dir) return `${base}${ext}`;
  for (let counter = 0; ; counter += 1) {
    const candidate = counter ? `${base}(${counter})${ext}` : `${base}${ext}`;

    // نفس الاسم المختار لملف آخر في نفس الطلب لم يُكتب على القرص بعد،
    // فلا يكفي فحص القرص وحده (وهو سبب تصادم الصور المتشابهة الأسماء).
    if (reserved?.has(candidate)) continue;
    if (await fileExists(path.join(dir, candidate))) {
      reserved?.add(candidate);
      continue;
    }
    reserved?.add(candidate);
    return candidate;
  }
};

const storage = multer.diskStorage({
  destination: async (req, file, cb) => {
    try {
      const awardType = req.params.awardType || (await getAwardMeta(req))?.awardType;
      if (!ALLOWED_AWARD_TYPES.includes(awardType)) return cb(new UploadError("AWARD_TYPE_INVALID"));

      const targetDir = path.join(baseUploadsDir, awardType, sectorDirFor(awardType, req));

      if (req._currentUploadDir !== targetDir) {
        await fs.promises.mkdir(targetDir, { recursive: true });
        req._currentUploadDir = targetDir; 
      }
      cb(null, targetDir);
    } catch (err) {
      cb(err);
    }
  },

  filename: (req, file, cb) => {
    // نُسلسل اختيار الاسم داخل الطلب ونحجز الأسماء المختارة، لأن multer قد
    // يختار أسماء أكثر من ملف متشابه الاسم قبل أن يُكتب أيٌّ منها على القرص.
    const previous = req._uploadNameQueue || Promise.resolve();
    const pickName = async () => {
      req._usedUploadNames ??= new Set();
      return buildStoredName(file, req._currentUploadDir, req._usedUploadNames);
    };
    const current = previous.then(pickName, pickName);
    req._uploadNameQueue = current.then(
      () => undefined,
      () => undefined,
    );
    current.then((name) => cb(null, name), (err) => cb(err));
  },
});

const fileFilter = (req, file, cb) => {
  if (!ALLOWED_MIME_TYPES.includes(file.mimetype)) return cb(new UploadError("FILE_TYPE_UNSUPPORTED"));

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

const hasPdfHeader = async (filePath) => {
  const handle = await fs.promises.open(filePath, "r");
  try {
    const { buffer, bytesRead } = await handle.read(Buffer.alloc(PDF_HEADER_SCAN_BYTES), 0, PDF_HEADER_SCAN_BYTES, 0);
    return buffer.subarray(0, bytesRead).includes("%PDF-");
  } finally {
    await handle.close();
  }
};

const removeFiles = (files) => Promise.all(files.map((f) => fs.promises.unlink(f.path).catch(() => {})));

const verifyUploadedFiles = async (req, res, next) => {
  const files = req.files
    ? Array.isArray(req.files)
      ? req.files
      : Object.values(req.files).flat()
    : req.file
      ? [req.file]
      : [];
  try {
    const results = await Promise.all(
    files.map(async (file) => {
      const detected = await fileTypeFromFile(file.path);
      if (!detected) return file.mimetype === "application/pdf" && (await hasPdfHeader(file.path));
      return ALLOWED_MIME_TYPES.includes(detected.mime) && detected.mime === file.mimetype;
    }),
  );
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
  awardUploadMetaFromAward,
  sectorDirFor,
  decodeOriginalName,
  UploadError,
  baseUploadsDir,
  MAX_FILE_SIZE,
};