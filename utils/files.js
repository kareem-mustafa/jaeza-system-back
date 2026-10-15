const fs = require("fs");
const path = require("path");
const { baseUploadsDir } = require("./multer");
const { RESEARCH_FILE_CATEGORIES } = require("../models/global/Attachment");

const ENTRY_FILE_FIELD_REGEX = /^add(\d+)_([A-Za-z]+)$/;
const UPLOADS_URL_PREFIX = /^\/?uploads\//;
const UPLOADS_ROOT = path.resolve(baseUploadsDir);

const safeDecode = (value) => {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
};

const getRequestFiles = (req) => (Array.isArray(req.files) ? req.files : []);

const groupFilesByEntryIndex = (files) => {
  const grouped = new Map();
  for (const file of files) {
    const match = ENTRY_FILE_FIELD_REGEX.exec(file.fieldname);
    if (!match) continue;
    const entryIndex = Number(match[1]);
    const category = match[2];
    if (!RESEARCH_FILE_CATEGORIES.includes(category)) continue;
    if (!grouped.has(entryIndex)) grouped.set(entryIndex, new Map());
    grouped.get(entryIndex).set(category, file);
  }
  return grouped;
};

const fileToUrl = (file) => {
  const relative = path
    .relative(UPLOADS_ROOT, path.resolve(file.path))
    .split(path.sep)
    .map(encodeURIComponent)
    .join("/");
  return `/uploads/${relative}`;
};

const urlToDiskPath = (url) => {
  const relative = safeDecode(String(url).replace(UPLOADS_URL_PREFIX, ""));
  const resolved = path.resolve(UPLOADS_ROOT, relative);
  if (!resolved.startsWith(UPLOADS_ROOT + path.sep)) {
    throw new Error("Invalid upload path");
  }
  return resolved;
};

const logUnlinkError = (err) => {
  if (err.code !== "ENOENT") console.error("unlink failed:", err.message);
};

/* مسح ملف محلي بأمان: بيرجّع true لو اتمسح، false لو مش موجود أو المسح فشل */
const safeUnlink = async (filePath) => {
  if (!filePath) return false;
  try {
    await fs.promises.unlink(filePath);
    return true;
  } catch (err) {
    logUnlinkError(err);
    return false;
  }
};

const safeUnlinkByUrl = async (url) => {
  if (!url) return;
  await safeUnlink(urlToDiskPath(url));
};

const deleteMulterFiles = async (files = []) => {
  await Promise.all(files.map((f) => safeUnlink(f.path)));
};

module.exports = {
  getRequestFiles,
  groupFilesByEntryIndex,
  fileToUrl,
  urlToDiskPath,
  safeUnlink,
  safeUnlinkByUrl,
  deleteMulterFiles,
};