const fs = require("fs");
const path = require("path");
const { baseUploadsDir } = require("./multer");
const { ALLOWED_CATEGORIES } = require("../models/global/Attachment");

const BASE_URL = process.env.BASE_URL || "http://localhost:3000";

const ENTRY_FILE_FIELD_REGEX = /^add(\d+)_([A-Za-z]+)$/;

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
  return `${BASE_URL}/uploads/${awardTypeFolder}/${file.filename}`;
};

const urlToDiskPath = (url) => {
  const relative = url.replace(/^https?:\/\/[^/]+/, "").replace(/^\/?uploads\//, "");
  return path.join(baseUploadsDir, relative);
};

const safeUnlinkByUrl = async (url) => {
  if (!url) return;
  try {
    await fs.promises.unlink(urlToDiskPath(url));
  } catch {}
};

const deleteMulterFiles = async (files = []) => {
  await Promise.all(files.map((f) => fs.promises.unlink(f.path).catch(() => {})));
};

module.exports = {
  getRequestFiles,
  groupFilesByEntryIndex,
  fileToUrl,
  safeUnlinkByUrl,
  deleteMulterFiles,
};
