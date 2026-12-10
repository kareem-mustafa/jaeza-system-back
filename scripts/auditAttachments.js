/**
 * فحص مطابقة روابط المرفقات للملفات على القرص (قراءة فقط، بدون تعديل).
 *
 * التشغيل: node scripts/auditAttachments.js
 *
 * يطبع لكل مرفق: الرابط، الاسم بعد فك التشفير، وهل الملف موجود بالاسم المشفّر
 * أو المفكوك أو باسم قريب (اختلاف تطبيع عربي/مسافات).
 */

require("dotenv").config();
const fs = require("fs");
const path = require("path");
const mongoose = require("mongoose");

const Attachment = require("../models/global/attachment");
const { baseUploadsDir } = require("../utils/appreciation/human/multer");

const UPLOADS_ROOT = path.resolve(baseUploadsDir);

const decodeOnce = (value) => {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
};

const normalize = (value) =>
  String(value)
    .normalize("NFC")
    .replace(/[\u00a0\u2000-\u200b]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const listDirNames = (dir) => {
  try {
    return fs.readdirSync(dir);
  } catch {
    return [];
  }
};

const resolveOnDisk = (url) => {
  const raw = String(url || "").replace(/^\/?uploads\//, "");
  const decoded = decodeOnce(raw).replace(/^\/?uploads\//, "");
  const candidates = [raw, decoded];
  const found = candidates
    .map((name) => ({ name, file: path.resolve(UPLOADS_ROOT, name) }))
    .filter((entry) => fs.existsSync(entry.file));
  return { raw, decoded, found };
};

const findSimilar = (decoded) => {
  const dir = path.dirname(path.resolve(UPLOADS_ROOT, decoded));
  const wanted = normalize(path.basename(decoded));
  const match = listDirNames(dir).find((name) => normalize(name) === wanted);
  return match ? path.join(dir, match) : null;
};

(async () => {
  await mongoose.connect(process.env.MONGO_URL);
  const docs = await Attachment.find({}).sort({ createdAt: 1 }).lean();

  let ok = 0;
  let fixable = 0;
  const missing = [];

  for (const doc of docs) {
    const { raw, decoded, found } = resolveOnDisk(doc.url);
    const expected = doc.fileName;

    if (found.length > 0) {
      const onDisk = path.basename(found[0].file);
      if (onDisk === expected) {
        ok += 1;
        continue;
      }
      console.log(`[MISMATCH] fileName="${expected}" disk="${onDisk}" url="${doc.url}"`);
      fixable += 1;
      continue;
    }

    const similar = findSimilar(decoded);
    if (similar) {
      console.log(`[SIMILAR] fileName="${expected}" disk="${path.basename(similar)}" url="${doc.url}"`);
      fixable += 1;
      continue;
    }

    console.log(`[MISSING] fileName="${expected}" decoded="${decoded}" raw="${raw}"`);
    missing.push(doc);
  }

  console.log(
    `\ntotal=${docs.length} ok=${ok} fixable=${fixable} missing=${missing.length}`,
  );
  if (missing.length > 0) {
    console.log("missing files (not deleted, not changed):");
    for (const doc of missing) console.log(`  - ${doc.fileName}`);
  }
  await mongoose.disconnect();
})().catch(async (err) => {
  console.error("AUDIT FAILED:", err.message);
  try {
    await mongoose.disconnect();
  } catch {}
  process.exit(1);
});
