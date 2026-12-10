// أدوات مشترك: getRequestFiles، groupFilesByEntryIndex، fileToUrl، diskPathToUrl، urlToDiskPath، resolveExistingUploadPath، safeDecode، encodeOnce.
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

 
const encodeOnce = (value) => encodeURIComponent(safeDecode(String(value ?? "")));

 
const encodeUrlSegment = (value) =>
  safeDecode(String(value ?? "")).replace(/[%#?]/g, (char) => encodeURIComponent(char));


 
const diskPathToUrl = (absolutePath) => {
  const relative = path
    .relative(UPLOADS_ROOT, path.resolve(absolutePath))
    .split(path.sep)
    .map(encodeUrlSegment)
    .join("/");
  return `/uploads/${relative}`;
};

const fileToUrl = (file) => diskPathToUrl(file.path);

 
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

 
const comparableUploadName = (fileName) => {
  const ext = path.extname(fileName);
  const stem = fileName.slice(0, fileName.length - ext.length).normalize("NFC");
  return `${stem.replace(/-\d+$/, "")}${ext.normalize("NFC")}`;
};

 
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

 
const contentDisposition = (fileName, type = "attachment") => {
  const raw = String(fileName || "file");
  const asciiFallback = raw.replace(/[^\x20-\x7E]/g, "_").replace(/["\\]/g, "_").trim() || "file";
  return `${type}; filename="${asciiFallback}"; filename*=UTF-8''${encodeOnce(raw)}`;
};


const getRequestFiles = (req) => (Array.isArray(req.files) ? req.files : []);

 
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