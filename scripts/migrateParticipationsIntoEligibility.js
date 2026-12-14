#!/usr/bin/env node
/**
 * نقل سجلات applicationparticipations القديمة إلى
 * applicanteligibilities.participations (مستند واحد لكل متقدم + جائزة + قطاع).
 *
 *   node scripts/migrateParticipationsIntoEligibility.js            # dry-run (بدون كتابة)
 *   node scripts/migrateParticipationsIntoEligibility.js --apply    # نسخ فعلي
 *
 * idempotent: أي applicationId موجود يُحدَّث ولا يُضاف مرة ثانية.
 * لا يُنشئ نسخة احتياطية ولا يحذف الكولكشن القديم.
 */
require("dotenv").config();
const mongoose = require("mongoose");
const ApplicantEligibility = require("../models/global/ApplicantEligibility");
const { RESTRICTION_YEARS } = require("../services/eligibilityService");

const apply = process.argv.includes("--apply");

const run = async () => {
  await mongoose.connect(process.env.MONGO_URL || process.env.MONGODB_URI, {
    autoIndex: false,
  });
  const db = mongoose.connection.db;
  const legacy = db.collection("applicationparticipations");
  const awards = db.collection("awards");

  const rows = await legacy.find({}).toArray();
  const report = {
    mode: apply ? "apply" : "dry-run",
    scanned: rows.length,
    createdDocs: 0,
    addedParticipations: 0,
    updatedParticipations: 0,
    alreadyPresent: 0,
    missingScope: 0,
    skipped: 0,
  };

  for (const row of rows) {
    let prizeId = row.prizeId ?? null;
    let sectorId = row.sectorId ?? null;
    if ((!prizeId || !sectorId) && row.awardId && mongoose.isValidObjectId(String(row.awardId))) {
      try {
        const award = await awards.findOne({ _id: new mongoose.Types.ObjectId(String(row.awardId)) });
        prizeId = prizeId ?? award?.type ?? null;
        sectorId = sectorId ?? award?.category ?? null;
      } catch {
        /* بلا نطاق → يُعدّ ضمن missingScope */
      }
    }
    if (!row.userId || !prizeId || !sectorId || !row.applicationId) {
      report.missingScope += 1;
      continue;
    }

    const trio = { userId: row.userId, prizeId, sectorId };
    const entry = {
      _id: row._id || new mongoose.Types.ObjectId(),
      applicationId: row.applicationId,
      userId: row.userId,
      awardId: row.awardId ?? null,
      prizeId,
      sectorId,
      submissionYear: row.submissionYear,
      submittedAt: row.submittedAt,
      applicationStatus: row.applicationStatus,
      source: row.source ?? "backfill",
      note: row.note ?? null,
    };

    let doc = await ApplicantEligibility.findOne(trio);
    if (!doc) {
      if (!apply) {
        report.createdDocs += 1;
        report.addedParticipations += 1;
        continue;
      }
      const year = Number(entry.submissionYear) || new Date(entry.submittedAt).getFullYear();
      await ApplicantEligibility.create({
        ...trio,
        participations: [entry],
        lastParticipationYear: year,
        nextEligibleYear: year + RESTRICTION_YEARS,
        origin: "submission",
        active: true,
      });
      report.createdDocs += 1;
      report.addedParticipations += 1;
      continue;
    }

    const list = Array.isArray(doc.participations) ? doc.participations : [];
    const index = list.findIndex(
      (p) => String(p.applicationId) === String(entry.applicationId),
    );
    if (index >= 0) {
      const current = list[index];
      const changed =
        String(current.applicationStatus || "") !== String(entry.applicationStatus || "") ||
        Number(current.submissionYear) !== Number(entry.submissionYear);
      if (!changed) {
        report.alreadyPresent += 1;
        continue;
      }
      if (apply) {
        const base = typeof current.toObject === "function" ? current.toObject() : current;
        list[index] = { ...base, ...entry };
        await doc.save();
      }
      report.updatedParticipations += 1;
      continue;
    }

    list.push(entry);
    if (apply) {
      const years = list.map((p) => Number(p.submissionYear) || 0).filter(Boolean);
      const latestYear = years.length ? Math.max(...years) : null;
      doc.participations = list;
      if (doc.origin !== "exception") {
        doc.lastParticipationYear = latestYear;
        doc.nextEligibleYear = latestYear != null ? latestYear + RESTRICTION_YEARS : doc.nextEligibleYear;
      }
      await doc.save();
    }
    report.addedParticipations += 1;
  }

  console.log(JSON.stringify(report, null, 2));
  await mongoose.disconnect();
};

run().catch((err) => {
  console.error("فشل نقل المشاركات:", err?.message);
  process.exit(1);
});
