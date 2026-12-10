// هجرة المناصب الإدارية: من عنصر نشاط مجتمعي إلى scientificActivity.administrativePositions.
//
//   node scripts/migrateAdministrativePositions.js            # dry run (بدون كتابة)
//   node scripts/migrateAdministrativePositions.js --apply    # كتابة
//
// آمنة للتكرار: بعد النقل لا يبقى أي نشاط بنوع «مناصب إدارية»، فالتشغيل الثاني لا يجد شيئًا.

const dns = require("dns");
dns.setServers(["8.8.8.8", "8.8.4.4"]);
require("dotenv").config();

const mongoose = require("mongoose");
const Attachment = require("../models/global/attachment");
const { MODULES } = require("../services/awardRegistry");
const { ADMINISTRATIVE_POSITION_PARENT } = require("../utils/communityActivities");

const APPLY = process.argv.includes("--apply");

const titlesOf = (value) =>
  (Array.isArray(value) ? value : value ? [value] : [])
    .map((item) => String(item || "").trim())
    .filter(Boolean);

/** يحسب التعديل لمستند واحد. يرجّع null لو لا شيء يتغير. */
const planDocument = (doc) => {
  const activity = doc?.scientificActivity;
  if (!activity || typeof activity !== "object") return null;

  const activities = Array.isArray(activity.communityActivities) ? activity.communityActivities : [];
  const positions = Array.isArray(activity.administrativePositions)
    ? activity.administrativePositions.map((position) => ({ ...position }))
    : [];

  // ملف المنصب القديم كان اسمه pdf
  let normalized = false;
  for (const position of positions) {
    if (position.pdf && !position.file) {
      position.file = position.pdf;
      delete position.pdf;
      normalized = true;
    }
  }

  const kept = [];
  const moved = [];
  for (const item of activities) {
    const titles = titlesOf(item?.title);
    if (!titles.includes(ADMINISTRATIVE_POSITION_PARENT)) {
      kept.push(item);
      continue;
    }
    const title = String(item?.administrativePosition || "").trim();
    const file = String(item?.file || item?.pdf || "").trim();
    if (!title && !file) continue; // لا بيانات تُنقل
    const entry = {};
    if (title) entry.title = [title];
    if (file) entry.file = file;
    moved.push(entry);
  }

  if (!moved.length && !normalized) return null;

  return {
    communityActivities: kept,
    administrativePositions: [...positions, ...moved],
    moved,
    files: moved.map((entry) => entry.file).filter(Boolean),
  };
};

const run = async () => {
  if (!process.env.MONGO_URL) throw new Error("MONGO_URL is not set");
  await mongoose.connect(process.env.MONGO_URL);

  let totalDocs = 0;
  const perCollection = [];
  const movedFiles = [];
  const touchedCollections = [];

  for (const { Application } of MODULES) {
    const collectionName = Application.collection.collectionName;
    const docs = await Application.find({
      $or: [
        { "scientificActivity.communityActivities.title": ADMINISTRATIVE_POSITION_PARENT },
        { "scientificActivity.administrativePositions.pdf": { $exists: true } },
      ],
    }).lean();

    let changed = 0;
    for (const doc of docs) {
      const plan = planDocument(doc);
      if (!plan) continue;
      changed += 1;
      movedFiles.push(...plan.files);
      if (APPLY) {
        await Application.updateOne(
          { _id: doc._id },
          {
            $set: {
              "scientificActivity.communityActivities": plan.communityActivities,
              "scientificActivity.administrativePositions": plan.administrativePositions,
            },
          },
        );
      }
    }

    totalDocs += changed;
    perCollection.push(`${collectionName}: ${changed}`);
    if (changed > 0) touchedCollections.push(collectionName);
  }

  // المرفقات: نفس الملفات، لكن التصنيف القديم pdf لازم يصبح file
  let attachmentsChanged = 0;
  if (movedFiles.length > 0) {
    const attachments = await Attachment.find({ url: { $in: movedFiles } }).lean();
    for (const attachment of attachments) {
      if (attachment.category === "pdf") {
        attachmentsChanged += 1;
        if (APPLY) {
          await Attachment.updateOne(
            { _id: attachment._id },
            { $set: { category: "file" } },
          );
        }
      }
    }
  }

  console.log(`${APPLY ? "APPLIED" : "DRY RUN"} — documents to change: ${totalDocs}`);
  console.log(`collections touched: ${touchedCollections.join(", ") || "none"}`);
  console.log(perCollection.filter((line) => !line.endsWith(": 0")).join("\n") || "(no documents)");
  console.log(`attachments to change: ${attachmentsChanged}`);

  await mongoose.disconnect();
};

module.exports = { planDocument };

if (require.main === module) {
  run().catch(async (err) => {
    console.error("Migration failed:", err.message);
    try {
      await mongoose.disconnect();
    } catch {}
    process.exit(1);
  });
}
