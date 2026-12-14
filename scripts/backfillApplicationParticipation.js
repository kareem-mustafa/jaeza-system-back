#!/usr/bin/env node
/**
 * تعبئة سجلات المشاركة من الطلبات القديمة — للجوائز الست فقط.
 *
 * الاستخدام:
 *   node scripts/backfillApplicationParticipation.js                # Dry-run (لا كتابة)
 *   node scripts/backfillApplicationParticipation.js --apply        # كتابة فعلية
 *   node scripts/backfillApplicationParticipation.js --out=report   # مسار ملفات التقرير
 *
 * ضمانات:
 *  - لا يكتب شيئًا في وضع Dry-run (الافتراضي).
 *  - Idempotent: Unique Index على applicationId + $setOnInsert.
 *  - لا يخمّن سنة الطلبات بلا تاريخ إرسال واضح: تُدرَج في «تحتاج مراجعة يدوية».
 *  - سنة التقديم = تاريخ أول انتقال إلى «معلّق» في statusHistory بتوقيت Africa/Cairo.
 */

require("dotenv").config();
const fs = require("fs");
const path = require("path");
const mongoose = require("mongoose");
const { MODULES } = require("../services/awardRegistry");
const ApplicantEligibility = require("../models/global/ApplicantEligibility");
const {
  COUNTED_APPLICATION_STATUSES,
  ELIGIBILITY_TIME_ZONE,
  recordParticipation,
  upsertEligibilityFromSubmission,
  participationsOf,
} = require("../services/eligibilityService");
const { yearInTimeZone, formatDateTimeInTimeZone } = require("../utils/timeZone");

const args = process.argv.slice(2);
const apply = args.includes("--apply");
const outArg = args.find((arg) => arg.startsWith("--out="));
const outBase = outArg
  ? outArg.slice("--out=".length)
  : path.join("reports", `participation-backfill-${Date.now()}`);

const isProduction = process.env.NODE_ENV === "production";
if (isProduction && !args.includes("--i-understand-production")) {
  console.error(
    "تم إيقاف السكربت لأنه يعمل على بيئة إنتاج. راجع التقرير أولًا (Dry-run)، ثم أضف --i-understand-production عند الاعتماد.",
  );
  process.exit(1);
}

const submittedAtOf = (application) => {
  const history = Array.isArray(application.statusHistory) ? application.statusHistory : [];
  for (let index = history.length - 1; index >= 0; index -= 1) {
    const entry = history[index];
    if (entry?.to === "pending" && entry?.changedAt) return new Date(entry.changedAt);
  }
  return null;
};

const participationsOfUser = async (userId) => {
  const docs = await ApplicantEligibility.find({ userId }).lean();
  return (docs || []).flatMap((doc) => participationsOf(doc));
};

const run = async () => {
  await mongoose.connect(process.env.MONGO_URL, { autoIndex: false });

  const report = {
    generatedAt: new Date().toISOString(),
    mode: apply ? "apply" : "dry-run",
    timeZone: ELIGIBILITY_TIME_ZONE,
    countedStatuses: COUNTED_APPLICATION_STATUSES,
    modules: [],
    records: [],
    manualReview: [],
    users: {},
  };

  const touchedUsers = new Set();
  // أقصى سنة مشاركة مخطَّطة لكل مستخدم — تُستخدم في ملخص الـDry-run
  // حيث لا تُكتب سجلات في قاعدة البيانات.
  const plannedYears = new Map();
  const trackYear = (userId, year) =>
    plannedYears.set(String(userId), Math.max(plannedYears.get(String(userId)) ?? 0, year));

  for (const entry of MODULES) {
    const moduleReport = { key: entry.key, prize: entry.prize, sector: entry.sector, scanned: 0, recorded: 0, alreadyRecorded: 0, manual: 0 };
    const applications = await entry.Application.find({
      status: { $in: COUNTED_APPLICATION_STATUSES },
    })
      .select("_id applicantId awardId status statusHistory createdAt")
      .lean();

    moduleReport.scanned = applications.length;
    for (const application of applications) {
      const submittedAt = submittedAtOf(application);
      if (!submittedAt) {
        moduleReport.manual += 1;
        report.manualReview.push({
          module: entry.key,
          applicationId: String(application._id),
          applicantId: String(application.applicantId),
          status: application.status,
          reason: "لا يوجد تاريخ إرسال نهائي واضح في سجل الحالات",
        });
        continue;
      }

      const submissionYear = yearInTimeZone(submittedAt, ELIGIBILITY_TIME_ZONE);
      const existingDoc = await ApplicantEligibility.findOne({
        "participations.applicationId": application._id,
      }).lean();
      const existing = participationsOf(existingDoc).find(
        (p) => String(p.applicationId) === String(application._id),
      );

      const record = {
        module: entry.key,
        applicationId: String(application._id),
        applicantId: String(application.applicantId),
        submissionYear,
        submittedAt: formatDateTimeInTimeZone(submittedAt, ELIGIBILITY_TIME_ZONE),
        alreadyRecorded: Boolean(existing),
      };
      report.records.push(record);

      if (existing) {
        moduleReport.alreadyRecorded += 1;
        touchedUsers.add(String(application.applicantId));
        trackYear(application.applicantId, existing.submissionYear);
        continue;
      }
      moduleReport.recorded += 1;
      touchedUsers.add(String(application.applicantId));
      trackYear(application.applicantId, submissionYear);

      if (apply) {
        await recordParticipation({
          applicationId: application._id,
          userId: application.applicantId,
          awardId: application.awardId,
          status: application.status,
          submittedAt,
          source: "backfill",
        });
      }
    }
    report.modules.push(moduleReport);
  }

  for (const userId of touchedUsers) {
    const userParticipations = await participationsOfUser(userId);
    const latest = [...userParticipations].sort(
      (a, b) =>
        Number(b.submissionYear ?? 0) - Number(a.submissionYear ?? 0) ||
        new Date(b.submittedAt ?? 0).getTime() - new Date(a.submittedAt ?? 0).getTime(),
    )[0];
    const plannedYear = plannedYears.get(String(userId)) ?? null;
    // في الـDry-run لا توجد سجلات جديدة، فنعرض السنة المخطَّطة بجوار المسجَّلة.
    const lastYear =
      Math.max(latest?.submissionYear ?? 0, plannedYear ?? 0) || null;
    report.users[userId] = {
      lastParticipationYear: lastYear,
      recordedYear: latest?.submissionYear ?? null,
      plannedYear,
    };
    if (apply) {
      // مستند أهلية لكل ثلاثية من مشاركاتها (الأحدث يغلق الفترة) — نفس مسار التقديم.
      const participations = (await participationsOfUser(userId)).sort(
        (a, b) =>
          Number(a.submissionYear ?? 0) - Number(b.submissionYear ?? 0) ||
          new Date(a.submittedAt ?? 0).getTime() - new Date(b.submittedAt ?? 0).getTime(),
      );
      for (const participation of participations || []) {
        await upsertEligibilityFromSubmission({
          userId,
          awardId: participation.awardId,
          prizeId: participation.prizeId,
          sectorId: participation.sectorId,
          submittedAt: participation.submittedAt,
          participation,
        });
      }
    }
  }

  fs.mkdirSync(path.dirname(outBase), { recursive: true });
  fs.writeFileSync(`${outBase}.json`, JSON.stringify(report, null, 2), "utf8");

  const csvLines = [
    "module,applicationId,applicantId,submissionYear,submittedAt,alreadyRecorded",
    ...report.records.map(
      (row) =>
        `${row.module},${row.applicationId},${row.applicantId},${row.submissionYear},${row.submittedAt},${row.alreadyRecorded}`,
    ),
  ];
  fs.writeFileSync(`${outBase}.csv`, csvLines.join("\n"), "utf8");

  console.log(JSON.stringify({
    mode: report.mode,
    modules: report.modules,
    manualReview: report.manualReview.length,
    users: Object.keys(report.users).length,
    report: `${outBase}.json`,
  }, null, 2));

  await mongoose.disconnect();
};

run().catch((err) => {
  console.error("فشل سكربت التعبئة:", err?.message);
  process.exit(1);
});
