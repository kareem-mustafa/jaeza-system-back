const multer = require("multer");
const path = require("path");
const fs = require("fs");
const { fileTypeFromFile } = require("file-type");
const Award = require("../models/global/Award"); // عدّل المسار حسب مكانه الفعلي عندك
const baseUploadsDir = path.join(__dirname, "../uploads");

const ALLOWED_AWARD_TYPES = [
  "general",
  "superiority",
  "encouraging",
  "appreciation",
];

// mapping من عنوان الجائزة (Prize.title) لنوعها الداخلي
const PRIZE_TITLE_TO_AWARD_TYPE = {
  "جائزة مساهمة تكليف النشر العلمى": "general",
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
const MAX_FILE_SIZE = 5 * 1024 * 1024;
const MAX_FILES_PER_REQUEST = 5;
const MAX_NAME_LENGTH = 100;

const decodeFileName = (originalname) => {
  let decodedName;
  try {
    decodedName = Buffer.from(originalname, "latin1").toString("utf8");
    if (/[^\u0000-\u007F\u0600-\u06FF\s\w.-]/.test(decodedName)) {
      decodedName = originalname;
    }
  } catch {
    decodedName = originalname;
  }
  return decodedName;
};

// بيجيب الـ award type من الـ awardId (Award -> type (Prize) -> title -> mapping)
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
          req._resolvedAwardType = await resolveAwardTypeFromAwardId(
            req.body.awardId,
          );
        }
        awardType = req._resolvedAwardType;
      }

      if (!ALLOWED_AWARD_TYPES.includes(awardType)) {
        return cb(new Error("نوع الجائزة غير صالح"));
      }

      const targetDir = path.join(baseUploadsDir, awardType);
      await fs.promises.mkdir(targetDir, { recursive: true });
      cb(null, targetDir);
    } catch (err) {
      cb(err);
    }
  },
  filename: (req, file, cb) => {
    const ext = MIME_TO_EXT[file.mimetype] || "";
    const decodedName = decodeFileName(file.originalname);

    let name = path
      .basename(decodedName, path.extname(decodedName))
      .replace(/\s+/g, "_")
      .replace(/[<>:"/\\|?*]/g, "")
      .replace(/^\.+/, "")
      .slice(0, MAX_NAME_LENGTH);

    if (!name) name = "file";

    const uniqueSuffix = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    cb(null, `${name}-${uniqueSuffix}${ext}`);
  },
});

const fileFilter = (req, file, cb) => {
  if (!ALLOWED_MIME_TYPES.includes(file.mimetype)) {
    return cb(
      new Error("نوع الملف غير مدعوم، مسموح فقط بـ PDF أو صور JPG/PNG")
    );
  }
  cb(null, true);
};

const upload = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: MAX_FILE_SIZE,
    files: MAX_FILES_PER_REQUEST,
  },
});

const verifyFileSignature = async (filePath, declaredMimeType) => {
  const detected = await fileTypeFromFile(filePath);

  if (!detected) {
    return declaredMimeType === "application/pdf";
  }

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
          message: "الملف المرفوع لا يطابق نوعه الحقيقي، تم رفضه لأسباب أمنية",
        });
      }
    }

    next();
  } catch (err) {
    next(err);
  }
};

module.exports = { upload, verifyUploadedFiles };