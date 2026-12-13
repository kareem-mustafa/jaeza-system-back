#!/usr/bin/env node
/**
 * ترحيل مستندات الأهلية للشكل الجديد (15 حقلًا):
 *  - سنة الإفراج (nextEligibleYear) هي السنة الوحيدة؛ تُنقل من الحقل القديم إن غابت.
 *  - سنة آخر مشاركة تبقى كما هي؛ لا تُشتق أبدًا من سنة البداية القديمة
 *    (تُحفظ بس لما الأدمن يدخلها) — وتُعدّ المستندات اللي كان عندها سنة بداية وما احتفظتش.
 *  - origin القديمة الخاصة بالترحيل تتحول إلى submission.
 *  - الحقول القديمة تُحذف، وفهرس سنة الإفراج القديم يُزال عبر syncIndexes.
 *
 * الاستخدام:
 *   node scripts/migrate-eligibility-v2.js            # Dry-run (لا كتابة)
 *   node scripts/migrate-eligibility-v2.js --apply    # كتابة فعلية
 */

require("dotenv").config();
const mongoose = require("mongoose");

const idStr = (value) => {
  if (!value) return null;
  if (typeof value === "string") return value;
  return String(value._id || value.id || value);
};
const trioKeyOf = (doc) =>
  `${idStr(doc.userId)}|${idStr(doc.prizeId)}|${idStr(doc.sectorId)}`;

// خطة نقية على نسخ المستندات: تُرجع العمليات (set/unset لكل _id) وتقريرًا.
function buildV2Plan(docs = []) {
  const operations = [];
  const report = {
    total: docs.length,
    affected: 0,
    withStartYearNotRetained: 0,
    needsManual: [],
    conflicts: [],
  };

  for (const raw of docs) {
    const doc = { ...raw, _id: idStr(raw._id) };
    const set = {};
    const unset = {};

    const hasNext = doc.nextEligibleYear !== undefined && doc.nextEligibleYear !== null;
    const hasRelease = doc.releaseYear !== undefined && doc.releaseYear !== null;
    if (!hasNext && hasRelease) set.nextEligibleYear = doc.releaseYear;
    if (!hasNext && !hasRelease) {
      report.needsManual.push({ id: doc._id, reason: "لا سنة إفراج ولا بديل لها" });
      continue;
    }

    if (doc.origin === "migration") set.origin = "submission";

    for (const field of ["startYear", "releaseYear", "openedEarlyFrom"]) {
      if (field in doc) unset[field] = "";
    }

    // سنة البداية القديمة ما بتتحولش أبدًا لسنة آخر مشاركة.
    if (
      (doc.lastParticipationYear === undefined || doc.lastParticipationYear === null) &&
      doc.startYear !== undefined &&
      doc.startYear !== null
    ) {
      report.withStartYearNotRetained += 1;
    }

    if (Object.keys(set).length > 0 || Object.keys(unset).length > 0) {
      operations.push({ id: doc._id, set, unset });
      report.affected += 1;
    }
  }

  // تعارض: أكثر من مستند نشط لنفس الثلاثية.
  const activeByTrio = new Map();
  for (const raw of docs) {
    if (raw.active === false) continue;
    const key = trioKeyOf(raw);
    if (key.startsWith("null|")) continue;
    if (!activeByTrio.has(key)) activeByTrio.set(key, []);
    activeByTrio.get(key).push(idStr(raw._id));
  }
  for (const [trio, ids] of activeByTrio) {
    if (ids.length > 1) report.conflicts.push({ trio, ids });
  }

  return { operations, report };
}

async function main() {
  const apply = process.argv.slice(2).includes("--apply");
  if (apply && process.env.NODE_ENV === "production" && !process.argv.slice(2).includes("--i-understand-production")) {
    console.error("تم إيقاف السكربت لأنه يعمل على بيئة إنتاج. شغّل dry-run أولًا، ثم أضف --i-understand-production عند الاعتماد.");
    process.exit(1);
  }

  await mongoose.connect(process.env.MONGO_URL || process.env.MONGODB_URI, { autoIndex: false });
  try {
    const collection = mongoose.connection.db.collection("applicanteligibilities");
    const docs = await collection.find({}).toArray();
    const { operations, report } = buildV2Plan(docs);

    if (apply) {
      for (const op of operations) {
        const update = {};
        if (Object.keys(op.set).length > 0) update.$set = op.set;
        if (Object.keys(op.unset).length > 0) update.$unset = op.unset;
        if (Object.keys(update).length > 0) {
          await collection.updateOne({ _id: new mongoose.Types.ObjectId(op.id) }, update);
        }
      }
      // يزيل فهرس سنة الإفراج القديم وينشئ فهارس الشكل الجديد.
      const ApplicantEligibility = require("../models/global/ApplicantEligibility");
      await ApplicantEligibility.syncIndexes();
      report.syncedIndexes = true;
    }

    console.log(JSON.stringify({ mode: apply ? "apply" : "dry-run", ...report, operations: operations.length }, null, 2));
  } finally {
    await mongoose.disconnect();
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error("فشل سكربت ترحيل الأهلية v2:", err && err.message);
    process.exit(1);
  });
}

module.exports = { buildV2Plan };
