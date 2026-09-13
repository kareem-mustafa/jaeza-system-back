const multer = require("multer");
const path = require("path");
const fs = require("fs");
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

const PRIZE_TITLE_TO_AWARD_TYPE = {
  "جائزة مساهمة تكليف النشر العلمى": "scientificPublishing",
  "جائزة الجامعة للتفوق": "superiority",
  "جائزة الجامعة التشجيعية": "encouraging",
  "جائزة الجامعة التقديرية": "appreciation",
};

const MIME_TO_EXT = {
  "application/pdf": ".pdf",
  "image/jpeg": ".jpg",
  "image/png": ".png",
};

const ALLOWED_MIME_TYPES = Object.keys(MIME_TO_EXT);
const MAX_FILE_SIZE = 20 * 1024 * 1024;
const MAX_FILES_PER_REQUEST = 20;

const resolveAwardTypeFromAwardId = async (awardId) => {
  if (!awardId) return null;
  const award = await Award.findById(awardId).populate("type", "title");
  if (!award || !award.type) return null;
  return PRIZE_TITLE_TO_AWARD_TYPE[award.type.title] || null;
};

const storage = multer.diskStorage({
  destination: async (req, file, cb) => {
    try {
      let awardType = req.params.awardType;
      if (!awardType) {
        if (!req._resolvedAwardType) {
          req._resolvedAwardType = await resolveAwardTypeFromAwardId(req.body.awardId);
        }
        awardType = req._resolvedAwardType;
      }
      if (!ALLOWED_AWARD_TYPES.includes(awardType)) {
        return cb(new Error("نوع الجائزة غير صالح"));
      }
      const targetDir = path.join(baseUploadsDir, awardType);
      await fs.promises.mkdir(targetDir, { recursive: true });
      req._currentUploadDir = targetDir;
      cb(null, targetDir);
    } catch (err) {
      cb(err);
    }
  },
  filename: (req, file, cb) => {
    const ext = MIME_TO_EXT[file.mimetype] || path.extname(file.originalname) || "";
    let base = path
      .basename(file.originalname, path.extname(file.originalname))
      .replace(/\s+/g, "_")
      .replace(/[<>:"/\\|?*]/g, "")
      .replace(/^\.+/, "")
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
    return cb(new Error("نوع الملف غير مدعوم، مسموح فقط بـ PDF أو صور JPG/PNG"));
  }
  cb(null, true);
};

const upload = multer({
  storage,
  fileFilter,
  limits: { fileSize: MAX_FILE_SIZE, files: MAX_FILES_PER_REQUEST },
});

const verifyFileSignature = async (filePath, declaredMimeType) => {
  const detected = await fileTypeFromFile(filePath);
  if (!detected) return declaredMimeType === "application/pdf";
  return ALLOWED_MIME_TYPES.includes(detected.mime) && detected.mime === declaredMimeType;
};

const verifyUploadedFiles = async (req, res, next) => {
  try {
    const files = req.files
      ? Array.isArray(req.files) ? req.files : Object.values(req.files).flat()
      : req.file ? [req.file] : [];

    for (const file of files) {
      const isValid = await verifyFileSignature(file.path, file.mimetype);
      if (!isValid) {
        await fs.promises.unlink(file.path).catch(() => {});
        return res.status(400).json({
          success: false,
          message: "الملف المرفوع لا يطابق نوعه الحقيقي، تم رفضه لأسباب أمنية",
        });
      }
    }
    next();
  } catch (err) {
    next(err);
  }
};

module.exports = {
  upload,
  verifyUploadedFiles,
  resolveAwardTypeFromAwardId,
  baseUploadsDir,
};
