#!/usr/bin/env node
/**
 * ترحيل تقييمات التشجيعية (القطاع الإنساني) إلى نموذج الاستمارة الجديد:
 *   أ = 60 (مجلس 25 + دولي 35) + ب = 40 (النشاط العلمي والمجتمعي) = 100.
 *
 * الاستخدام:
 *   node scripts/migrate-encouraging-human-evaluation.js            # Dry-run (تقرير فقط)
 *   node scripts/migrate-encouraging-human-evaluation.js --apply    # كتابة فعلية
 *   node scripts/migrate-encouraging-human-evaluation.js --apply --force
 *       # تشمل التقييمات المقفولة (lockedByJudgeAt)
 *
 * القواعد:
 *  - councilApprovedResearchScore الجديد = min(25, مجموع صفوف councilApproved)
 *  - internationalResearchScore = min(35, مجموع صفوف researchScores + أدوارها)
 *    ولو مفيش صفوف، يُشتق من قسم التقييم الدولي القديم (نوع + دور) بسقف 35.
 *  - القيمة القديمة المجمعة تتحفظ في legacyCouncilApprovedResearchScore.
 *  - scientificActivity كما هو، وmyFinalScore/finalScore يُعاد حسابهما بسقف 100.
 *  - التقييم المقفول لا يُلمس من غير --force.
 *  - المفتاح القديم لقسم ب يُحذف من المستند عند الكتابة ويُسجَّل في سطر
 *    التدقيق المطبوع (التقرير) مع سبب الترحيل.
 */

require("dotenv").config();
const mongoose = require("mongoose");

const REASON = "ترحيل إلى نموذج الاستمارة الجديد";
const COUNCIL_CAP = 25;
const INTERNATIONAL_CAP = 35;
const ACTIVITY_CAP = 40;
const FINAL_CAP = 100;
const LEGACY_KEY = "internationalResearchEvaluationScore";

const round2 = (value) => Math.round((Number(value) || 0) * 100) / 100;
const clamp = (value, max) => Math.min(Math.max(Number(value) || 0, 0), max);

const sumRows = (rows, withRole) =>
  round2(
    (Array.isArray(rows) ? rows : []).reduce(
      (sum, row) =>
        sum +
        (Number(row?.researchScore) || 0) +
        (withRole ? Number(row?.researcherRoleScore) || 0 : 0),
      0,
    ),
  );

const planEvaluation = (evaluation = {}) => {
  const ev = evaluation && typeof evaluation === "object" ? evaluation : {};
  const legacySection = ev[LEGACY_KEY];
  const hasLegacySection =
    legacySection && typeof legacySection === "object" && !Array.isArray(legacySection);

  const councilFromRows = sumRows(ev.councilApproved, false);
  const internationalFromRows = sumRows(ev.researchScores, true);
  const hasCouncilRows = Array.isArray(ev.councilApproved) && ev.councilApproved.length > 0;
  const hasInternationalRows =
    Array.isArray(ev.researchScores) && ev.researchScores.length > 0;

  let councilScore;
  if (hasCouncilRows) councilScore = round2(clamp(councilFromRows, COUNCIL_CAP));
  else if (typeof ev.councilApprovedResearchScore === "number") {
    // من غير صفوف: القيمة القديمة المجمعة لا يمكن فصلها، فيُحتفظ بها
    // بسقف المجلس الجديد وتُسجَّل القيمة الأصلية في الحقل الاحتياطي.
    councilScore = round2(clamp(ev.councilApprovedResearchScore, COUNCIL_CAP));
  } else councilScore = 0;

  let internationalScore;
  if (hasInternationalRows) {
    internationalScore = round2(clamp(internationalFromRows, INTERNATIONAL_CAP));
  } else if (typeof ev.internationalResearchScore === "number") {
    internationalScore = round2(clamp(ev.internationalResearchScore, INTERNATIONAL_CAP));
  } else if (hasLegacySection) {
    const legacyTotal =
      typeof legacySection.total === "number"
        ? legacySection.total
        : (Number(legacySection.researchTypeScore) || 0) +
          (Number(legacySection.researcherRoleScore) || 0);
    internationalScore = round2(clamp(legacyTotal, INTERNATIONAL_CAP));
  } else internationalScore = 0;

  const activity = ev.scientificActivity || {};
  const activityTotal = round2(
    clamp(
      typeof activity.total === "number"
        ? activity.total
        : Object.values(activity).reduce((sum, v) => sum + (Number(v) || 0), 0),
      ACTIVITY_CAP,
    ),
  );
  const finalScore = round2(
    clamp(councilScore + internationalScore + activityTotal, FINAL_CAP),
  );

  return {
    councilScore,
    internationalScore,
    activityTotal,
    finalScore,
    legacySectionTotal: hasLegacySection
      ? round2(
          typeof legacySection.total === "number"
            ? legacySection.total
            : (Number(legacySection.researchTypeScore) || 0) +
                (Number(legacySection.researcherRoleScore) || 0),
        )
      : null,
    hasLegacySection,
  };
};

const isAlreadyMigrated = (evaluation = {}, plan) =>
  evaluation.internationalResearchScore !== undefined &&
  !plan.hasLegacySection &&
  round2(evaluation.councilApprovedResearchScore ?? 0) === plan.councilScore &&
  round2(evaluation.internationalResearchScore ?? 0) === plan.internationalScore &&
  round2(evaluation.finalScore ?? 0) === plan.finalScore;

async function main() {
  const args = process.argv.slice(2);
  const apply = args.includes("--apply");
  const force = args.includes("--force");
  if (force && !apply) {
    console.log("--force لا معنى له من غير --apply (Dry-run لا يكتب شيئًا).");
  }

  const uri = process.env.MONGO_URL || process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGO_URL أو MONGODB_URI غير معرّف في .env");
  await mongoose.connect(uri, { autoIndex: false });

  // الموديل الحقيقي حتى تُحترم سقوف الـschema الجديدة عند الحفظ.
  const Evaluation = require("../models/encouraging/human/evaluation");
  const docs = await Evaluation.find({}).lean();
  console.log(
    apply
      ? "وضع الكتابة الفعلية (--apply)"
      : "وضع Dry-run — لن تُكتب أي بيانات (استخدم --apply للكتابة)",
  );
  console.log(`عدد التقييمات: ${docs.length}`);

  let migrated = 0;
  let skippedLocked = 0;
  let skippedCurrent = 0;

  for (const doc of docs) {
    const evaluation = doc.evaluation || {};
    const plan = planEvaluation(evaluation);
    const before = {
      councilApprovedResearchScore: evaluation.councilApprovedResearchScore ?? null,
      internationalResearchScore: evaluation.internationalResearchScore ?? null,
      finalScore: evaluation.finalScore ?? null,
      myFinalScore: doc.myFinalScore ?? null,
    };

    if (isAlreadyMigrated(evaluation, plan)) {
      skippedCurrent += 1;
      continue;
    }

    const locked = Boolean(doc.lockedByJudgeAt);
    console.log(
      `[${doc._id}] ${locked ? "مقفول — " : ""}قبل: ${JSON.stringify(before)} ` +
        `← بعد: مجلس=${plan.councilScore}، دولي=${plan.internationalScore}، ` +
        `نشاط=${plan.activityTotal}، إجمالي=${plan.finalScore}` +
        (plan.hasLegacySection
          ? ` (قسم ب القديم=${plan.legacySectionTotal} سيُحذف — ${REASON})`
          : ""),
    );

    if (locked && !force) {
      skippedLocked += 1;
      console.log(`  ↪ تخطي: التقييم مقفول (lockedByJudgeAt) ويحتاج --force`);
      continue;
    }
    if (!apply) continue;

    const stored = await Evaluation.findById(doc._id);
    if (!stored) continue;
    if (
      stored.evaluation.legacyCouncilApprovedResearchScore === null ||
      stored.evaluation.legacyCouncilApprovedResearchScore === undefined
    ) {
      stored.evaluation.legacyCouncilApprovedResearchScore =
        typeof evaluation.councilApprovedResearchScore === "number"
          ? evaluation.councilApprovedResearchScore
          : null;
    }
    stored.evaluation.councilApprovedResearchScore = plan.councilScore;
    stored.evaluation.internationalResearchScore = plan.internationalScore;
    if (stored.evaluation.scientificActivity) {
      stored.evaluation.scientificActivity.total = plan.activityTotal;
    }
    stored.evaluation.finalScore = plan.finalScore;
    stored.myFinalScore = plan.finalScore;
    // حذف مفتاح قسم ب القديم من المستند (بعد حفظ قيمته في سطر التدقيق أعلاه).
    if (stored.evaluation[LEGACY_KEY] !== undefined) {
      stored.evaluation[LEGACY_KEY] = undefined;
    }
    await stored.save();
    migrated += 1;
  }

  console.log(
    `النتيجة: تم ترحيل ${migrated}، تُرك مقفول ${skippedLocked}، ` +
      `بالفعل بالنموذج الجديد ${skippedCurrent}` +
      (apply ? "" : " — Dry-run: لم يُكتب شيء"),
  );
  await mongoose.disconnect();
}

if (require.main === module) {
  main().catch(async (err) => {
    console.error(err);
    await mongoose.disconnect().catch(() => {});
    process.exit(1);
  });
}

module.exports = { planEvaluation, isAlreadyMigrated, REASON };
