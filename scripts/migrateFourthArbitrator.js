// هجرة المحكم الرابع القديم.
//
//   node scripts/migrateFourthArbitrator.js            # dry run
//   node scripts/migrateFourthArbitrator.js --apply    # كتابة
//
// 1) يشيل الحقل القديم `fourthArbitrator` من المستندات.
// 2) يكمّل سجل `replacedJudges` اللي من غير تقييم — فقط من تقييم محفوظ فعليًا
//    لنفس المحكم في كوليكشن التقييمات. لو مفيش تقييم، السجل يفضل زي ما هو (بدون تخمين).
//
// آمنة للتكرار: بعد الحذف والتعبئة لا يبقى حقل قديم ولا سجل قابل للتعبئة.

const dns = require("dns");
dns.setServers(["8.8.8.8", "8.8.4.4"]);
require("dotenv").config();

const mongoose = require("mongoose");
const { MODULES } = require("../services/awardRegistry");

const APPLY = process.argv.includes("--apply");
const isEmptyValue = (value) => value === null || value === undefined || value === "";

/**
 * يحسب التعديل لمستند واحد.
 * evaluations: تقييمات نفس الطلب (كائنات مسطّحة من الـDB).
 */
const planDocument = (doc, evaluations = []) => {
  const legacyField = doc.fourthArbitrator !== undefined;
  const history = Array.isArray(doc.replacedJudges) ? doc.replacedJudges : [];
  const byJudge = new Map(
    evaluations.map((entry) => [String(entry.judgeId || entry.judge || ""), entry]),
  );

  let filled = 0;
  const nextHistory = history.map((record) => {
    if (!record || record.evaluation) return record;
    const evaluation = byJudge.get(String(record.judge || ""));
    if (!evaluation) return record;
    filled += 1;
    return {
      ...record,
      evaluation: evaluation.evaluation ?? evaluation.scores ?? evaluation,
      finalScore: record.finalScore ?? evaluation.finalScore ?? evaluation.totalScore ?? null,
      statusOfJudgment: record.statusOfJudgment || evaluation.statusOfJudgment || "مستبدل",
    };
  });

  if (!legacyField && filled === 0) return null;
  return { unsetLegacy: legacyField, replacedJudges: nextHistory, filled };
};

const run = async () => {
  if (!process.env.MONGO_URL) throw new Error("MONGO_URL is not set");
  await mongoose.connect(process.env.MONGO_URL);

  let legacyDocs = 0;
  let filledRecords = 0;
  const perCollection = [];

  for (const { Application, Evaluation } of MODULES) {
    const collectionName = Application.collection.collectionName;
    const docs = await Application.find({
      $or: [
        { fourthArbitrator: { $exists: true } },
        { "replacedJudges.evaluation": null },
      ],
    }).lean();

    let changed = 0;
    for (const doc of docs) {
      const evaluations = Evaluation
        ? await Evaluation.find({ application: doc._id }).lean()
        : [];
      const plan = planDocument(doc, evaluations);
      if (!plan) continue;

      changed += 1;
      if (plan.unsetLegacy) legacyDocs += 1;
      filledRecords += plan.filled;

      if (APPLY) {
        const update = { $set: { replacedJudges: plan.replacedJudges } };
        if (plan.unsetLegacy) update.$unset = { fourthArbitrator: "" };
        // الحقل القديم غير موجود في الـschema، وMongoose بيحذفه من الـupdate — نكتب بالـdriver مباشرة
        await Application.collection.updateOne({ _id: doc._id }, update);
      }
    }

    perCollection.push(`${collectionName}: ${changed}`);
  }

  console.log(`${APPLY ? "APPLIED" : "DRY RUN"} — documents to change: ${perCollection.reduce((sum, line) => sum + Number(line.split(": ")[1]), 0)}`);
  console.log(`legacy fourthArbitrator fields removed: ${legacyDocs}`);
  console.log(`replaced judges filled from saved evaluations: ${filledRecords}`);
  console.log(perCollection.filter((line) => !line.endsWith(": 0")).join("\n") || "(no documents)");
  console.log("records with no saved evaluation stay unchanged (no guessing)");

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
