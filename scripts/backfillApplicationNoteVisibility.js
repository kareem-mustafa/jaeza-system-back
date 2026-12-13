"use strict";
// Script لمرة واحدة: ملء حقل visibility على ملاحظات الطلبات القديمة المحفوظة
// قبل إضافة الحقل. الاشتقاق: visibleToApplicant=true ← "applicant"،
// وfalse ← "judge"، وfalse ومنشئها مدير نظام ← "internal"، مع مزامنة
// visibleToApplicant المشتق للتوافق.
// الاستخدام: node scripts/backfillApplicationNoteVisibility.js [--dry-run]

require("dotenv").config();
const mongoose = require("mongoose");
const ApplicationNote = require("../models/global/ApplicationNote");
const User = require("../models/global/User");

const VISIBILITIES = ["applicant", "judge", "internal"];

const deriveVisibility = (note, creatorRole) => {
  if (note && VISIBILITIES.includes(note.visibility)) return note.visibility;
  if (note && note.visibleToApplicant === false) {
    return creatorRole === "admin" || creatorRole === "supervisor" ? "internal" : "judge";
  }
  return "applicant";
};

const main = async () => {
  const dryRun = process.argv.includes("--dry-run");
  const uri = process.env.MONGO_URL || process.env.MONGODB_URI || process.env.MONGO_URI;
  if (!uri) throw new Error("MONGO_URL missing");
  await mongoose.connect(uri);
  console.log("Connected:", mongoose.connection.name, dryRun ? "(dry-run)" : "");

  const notesCollection = ApplicationNote.collection;
  const usersCollection = User.collection;
  const pending = await notesCollection
    .find({ visibility: { $nin: VISIBILITIES } })
    .toArray();
  console.log(`notes missing visibility: ${pending.length}`);

  const creatorIds = [
    ...new Set(
      pending
        .map((note) => (note.createdBy ? String(note.createdBy) : null))
        .filter(Boolean),
    ),
  ];
  const objectIds = creatorIds
    .map((id) => {
      try {
        return new mongoose.Types.ObjectId(id);
      } catch {
        return null;
      }
    })
    .filter(Boolean);
  const roleByUserId = new Map();
  if (objectIds.length > 0) {
    const creators = await usersCollection
      .find({ _id: { $in: objectIds } }, { projection: { role: 1 } })
      .toArray();
    for (const creator of creators) roleByUserId.set(String(creator._id), creator.role || null);
  }

  const counts = { applicant: 0, judge: 0, internal: 0 };
  let updated = 0;
  for (const note of pending) {
    const creatorRole = note.createdBy ? roleByUserId.get(String(note.createdBy)) : null;
    const visibility = deriveVisibility(note, creatorRole);
    counts[visibility] += 1;
    if (dryRun) {
      console.log(`[dry-run] note=${note._id} visibility=${visibility}`);
      continue;
    }
    const res = await notesCollection.updateOne(
      { _id: note._id },
      { $set: { visibility, visibleToApplicant: visibility === "applicant" } },
    );
    updated += res.modifiedCount || 0;
  }
  console.log(
    `derived=${JSON.stringify(counts)}, updated=${updated}, remaining=${pending.length - updated}`,
  );

  await mongoose.disconnect();
  console.log("Backfill done.");
  process.exit(0);
};

if (require.main === module) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}

module.exports = { deriveVisibility, VISIBILITIES };
