const fs = require("fs");
const path = require("path");
const { baseUploadsDir } = require("./multer");
const { ALLOWED_CATEGORIES } = require("../models/global/Attachment");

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

/**

 * @param {string} [name]
 * @returns {string}
 */
const decodeOriginalName = (name = "") => {
  if (/[^\u0000-\u00ff]/.test(name)) return name.normalize("NFC");
  const decoded = Buffer.from(name, "latin1").toString("utf8");
  return (decoded.includes("\uFFFD") ? name : decoded).normalize("NFC");
};

const getRequestFiles = (req) => (Array.isArray(req.files) ? req.files : []);

const groupFilesByEntryIndex = (files) => {
  const grouped = new Map();
  for (const file of files) {
    const match = ENTRY_FILE_FIELD_REGEX.exec(file.fieldname);
    if (!match) continue;
    const entryIndex = Number(match[1]);
    const category = match[2];
    if (!ALLOWED_CATEGORIES.includes(category)) continue;
    if (!grouped.has(entryIndex)) grouped.set(entryIndex, new Map());
    grouped.get(entryIndex).set(category, file);
  }
  return grouped;
};

const fileToUrl = (file) => {
  const awardTypeFolder = path.basename(path.dirname(file.path));
  return `/uploads/${encodeURIComponent(awardTypeFolder)}/${encodeURIComponent(file.filename)}`;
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

const safeUnlinkByUrl = async (url) => {
  if (!url) return;
  try {
    await fs.promises.unlink(urlToDiskPath(url));
  } catch (err) {
    logUnlinkError(err);
  }
};

const deleteMulterFiles = async (files = []) => {
  await Promise.all(
    files.map((f) => fs.promises.unlink(f.path).catch(logUnlinkError)),
  );
};

module.exports = {
  decodeOriginalName,
  getRequestFiles,
  groupFilesByEntryIndex,
  fileToUrl,
  urlToDiskPath,
  safeUnlinkByUrl,
  deleteMulterFiles,
};