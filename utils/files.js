const fs = require("fs");
const path = require("path");
const { baseUploadsDir } = require("./multer");
const { RESEARCH_FILE_CATEGORIES } = require("../models/global/Attachment");

const ENTRY_FILE_FIELD_REGEX = /^add(\d+)_([A-Za-z]+)$/;
const UPLOADS_URL_PREFIX = /^\/?uploads\//;
const UPLOADS_ROOT = path.resolve(baseUploadsDir);

// ───────── الترميز ─────────

/** يفك الـencoding دون إفساد النص إذا كان فيه % غير صالح. */
const safeDecode = (value) => {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
};

/**
 * ترميز مرة واحدة فقط: يفك أي encoding قديم أولًا ثم ينفّذ encode،
 * فلا يوجد ترميز مزدوج (%20 → %2520) إذا عولج الملف نفسه أكثر من مرة.
 * يُستخدم للـheaders (Content-Disposition) وليس للروابط المخزّنة.
 */
const encodeOnce = (value) => encodeURIComponent(safeDecode(String(value ?? "")));

/**
 * للروابط المخزّنة: يُخزَّن الاسم العربي (وأي حرف عادي) كما هو،
 * ونرمّز فقط الحروف التي تُفسد الرابط نفسه: % (بداية ترميز) و # (fragment) و ? (query).
 * يفك أي encoding قديم أولًا، فلا يوجد ترميز مزدوج.
 */
const encodeUrlSegment = (value) =>
  safeDecode(String(value ?? "")).replace(/[%#?]/g, (char) => encodeURIComponent(char));

// ───────── الروابط والمسارات ─────────

/** المسار على الـ disk → الرابط المخزّن في قاعدة البيانات (عربي مقروء، بدون ترميز كامل). */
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
 * نفك الـencoding أولًا (يعمل مع الروابط القديمة المشفّرة والجديدة العربية)،
 * ونرفض أي مسار يقع خارج مجلد الرفع.
 */
const urlToDiskPath = (url) => {
  const relative = safeDecode(String(url).replace(UPLOADS_URL_PREFIX, ""));
  const resolved = path.resolve(UPLOADS_ROOT, relative);
  if (!resolved.startsWith(UPLOADS_ROOT + path.sep)) throw new Error("Invalid upload path");
  return resolved;
};

const fileExists = (filePath) =>
  fs.promises.access(filePath).then(
    () => true,
    () => false,
  );

/** اسم ملف موحّد للمقارنة: NFC + تجاهل لاحقة التعارض الرقمية (-2/-3/...). */
const comparableUploadName = (fileName) => {
  const ext = path.extname(fileName);
  const stem = fileName.slice(0, fileName.length - ext.length).normalize("NFC");
  return `${stem.replace(/-\d+$/, "")}${ext.normalize("NFC")}`;
};

/**
 * مسار قراءة آمن لملف مرفوع:
 *  - الاسم المخزّن كما هو أولًا.
 *  - إن لم يوجد، نبحث في نفس المجلد عن نسخة بنفس الاسم بعد تجاهل لاحقة
 *    التعارض (-2/-3/...) التي تضيفها إعادة التسمية عند استبدال ملف قديم.
 *    سجلات قديمة قد تشير للاسم ذي اللاحقة بينما الملف أُعيد تسميته للاسم النظيف.
 *  - لا نخمّن عند وجود أكثر من مرشح، والنتيجة تبقى داخل مجلد الرفع.
 * للقراءة فقط (view/static) — لا تستخدمه للحذف أو الكتابة.
 * @returns {Promise<string|null>}
 */
const resolveExistingUploadPath = async (url) => {
  const exact = urlToDiskPath(url);
  if (await fileExists(exact)) return exact;

  const dir = path.dirname(exact);
  let entries;
  try {
    entries = await fs.promises.readdir(dir, { withFileTypes: true });
  } catch {
    return null;
  }

  const target = comparableUploadName(path.basename(exact));
  let match = null;
  for (const entry of entries) {
    if (!entry.isFile() || comparableUploadName(entry.name) !== target) continue;
    if (match) return null;
    match = path.join(dir, entry.name);
  }

  if (!match || !match.startsWith(UPLOADS_ROOT + path.sep)) return null;
  return match;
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

/** يجمع ملفات الأبحاث (add<index>_<category>) → Map<entryIndex, Map<category, file>>. */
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

/** يحذف ملفًا بأمان: true إذا حُذف، false إذا لم يوجد أو فشل المسح (يُسجَّل الفشل غير ENOENT). */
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
  resolveExistingUploadPath,
  safeDecode,
  encodeOnce,
  encodeUrlSegment,
  contentDisposition,
  safeUnlink,
  safeUnlinkByUrl,
  deleteMulterFiles,
};