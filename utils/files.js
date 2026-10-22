const fs = require("fs");
const path = require("path");
const { baseUploadsDir } = require("./multer");
const { RESEARCH_FILE_CATEGORIES } = require("../models/global/Attachment");

const ENTRY_FILE_FIELD_REGEX = /^add(\d+)_([A-Za-z]+)$/;
const UPLOADS_URL_PREFIX = /^\/?uploads\//;
const UPLOADS_ROOT = path.resolve(baseUploadsDir);

// ───────── الترميز ─────────

/** بيفك الـ encoding من غير ما يبوّظ النص لو فيه % مش صالح. */
const safeDecode = (value) => {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
};

/**
 * ترميز مرة واحدة بس: بيفك أي encoding قديم الأول وبعدين يعمل encode،
 * فمفيش ترميز مزدوج (%20 → %2520) لما نفس الملف يتعالج أكتر من مرة.
 * بيُستخدم للـ headers (Content-Disposition) مش للروابط المخزّنة.
 */
const encodeOnce = (value) => encodeURIComponent(safeDecode(String(value ?? "")));

/**
 * للروابط المخزّنة: الاسم العربي (وأي حرف عادي) بيتخزّن زي ما هو،
 * وبنرمّز بس الحروف اللي بتبوّظ الرابط نفسه: % (بداية ترميز) و # (fragment) و ? (query).
 * بيفك أي encoding قديم الأول، فمفيش ترميز مزدوج.
 */
const encodeUrlSegment = (value) =>
  safeDecode(String(value ?? "")).replace(/[%#?]/g, (char) => encodeURIComponent(char));

// ───────── الروابط والمسارات ─────────

/** المسار على الـ disk → الرابط المخزّن في قاعدة البيانات (عربي مقروء، من غير ترميز كامل). */
const diskPathToUrl = (absolutePath) => {
  const relative = path
    .relative(UPLOADS_ROOT, path.resolve(absolutePath))
    .split(path.sep)
    .map(encodeUrlSegment)
    .join("/");
  return `/uploads/${relative}`;
};

const fileToUrl = (file) => diskPathToUrl(file.path);

/**
 * الرابط المخزّن → المسار على الـ disk.
 * بنفك الـ encoding الأول (بيشتغل مع الروابط القديمة المشفّرة والجديدة العربية)،
 * ونرفض أي مسار بيطلع برا مجلد الرفع.
 */
const urlToDiskPath = (url) => {
  const relative = safeDecode(String(url).replace(UPLOADS_URL_PREFIX, ""));
  const resolved = path.resolve(UPLOADS_ROOT, relative);
  if (!resolved.startsWith(UPLOADS_ROOT + path.sep)) throw new Error("Invalid upload path");
  return resolved;
};

/**
 * هيدر Content-Disposition باسم عربي صحيح:
 * filename*=UTF-8''<encoded> للمتصفحات الحديثة + filename="..." (ASCII) كـ fallback.
 */
const contentDisposition = (fileName, type = "attachment") => {
  const raw = String(fileName || "file");
  const asciiFallback = raw.replace(/[^\x20-\x7E]/g, "_").replace(/["\\]/g, "_").trim() || "file";
  return `${type}; filename="${asciiFallback}"; filename*=UTF-8''${encodeOnce(raw)}`;
};

// ───────── ملفات الطلب ─────────

const getRequestFiles = (req) => (Array.isArray(req.files) ? req.files : []);

/** بيجمّع ملفات الأبحاث (add<index>_<category>) → Map<entryIndex, Map<category, file>>. */
const groupFilesByEntryIndex = (files) => {
  const grouped = new Map();

  for (const file of files) {
    const match = ENTRY_FILE_FIELD_REGEX.exec(file.fieldname);
    if (!match) continue;

    const [, index, category] = match;
    if (!RESEARCH_FILE_CATEGORIES.includes(category)) continue;

    const entryIndex = Number(index);
    if (!grouped.has(entryIndex)) grouped.set(entryIndex, new Map());
    grouped.get(entryIndex).set(category, file);
  }

  return grouped;
};

// ───────── المسح ─────────

/** بيمسح ملف بأمان: true لو اتمسح، false لو مش موجود أو المسح فشل (الفشل غير ENOENT بيتسجّل). */
const safeUnlink = async (filePath) => {
  if (!filePath) return false;
  try {
    await fs.promises.unlink(filePath);
    return true;
  } catch (err) {
    if (err.code !== "ENOENT") console.error("unlink failed:", err.message);
    return false;
  }
};

const safeUnlinkByUrl = async (url) => {
  if (url) await safeUnlink(urlToDiskPath(url));
};

const deleteMulterFiles = async (files = []) => {
  await Promise.all(files.map((file) => safeUnlink(file.path)));
};

module.exports = {
  getRequestFiles,
  groupFilesByEntryIndex,
  fileToUrl,
  diskPathToUrl,
  urlToDiskPath,
  safeDecode,
  encodeOnce,
  encodeUrlSegment,
  contentDisposition,
  safeUnlink,
  safeUnlinkByUrl,
  deleteMulterFiles,
};