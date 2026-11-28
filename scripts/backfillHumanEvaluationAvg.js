"use strict";
// Script لمرة واحدة: backfill حقل finalAvgScore على مستندات الـevaluations
// القديمة (المحفوظة قبل نقل تخزين المتوسط إلى الـevaluations) لجوائز
// العلوم الإنسانية الثلاثة — يحسب المتوسط من درجات المحكّمين المخزنة،
// لكل طلب، ويكتبه على كل مستندات تقييمات الطلب.
// الاستخدام: node scripts/backfillHumanEvaluationAvg.js

require("dotenv").config();
const mongoose = require("mongoose");

const EXCLUDED_JUDGMENT_STATUSES = ["مرفوض", "مستبدل"];
const round2 = (n) => Math.round(n * 100) / 100;

const TREES = [
  "appreciationevaluationhumansectors",
  "encouragingevaluationhumansectors",
  "superiorityevaluationhumansectors",
];

(async () => {
  const uri = process.env.MONGO_URL || process.env.MONGODB_URI || process.env.MONGO_URI;
  if (!uri) throw new Error("MONGO_URL missing");
  await mongoose.connect(uri);
  console.log("Connected:", mongoose.connection.name);

  for (const name of TREES) {
    if (!mongoose.connection.db.listCollections({ name }).hasNext()) {
      console.log(`[${name}] collection not found — skipped`);
      continue;
    }
    const col = mongoose.connection.db.collection(name);
    const beforeNull = await col.countDocuments({ finalAvgScore: { $eq: null } });
    const total = await col.countDocuments({});
    console.log(`[${name}] total=${total}, finalAvgScore=null before=${beforeNull}`);

    const pipeline = [
      { $group: { _id: "$application", docs: { $push: "$$ROOT" } } },
    ];
    const groups = await col.aggregate(pipeline).toArray();
    let updated = 0;
    for (const group of groups) {
      const counted = group.docs.filter(
        (d) => !EXCLUDED_JUDGMENT_STATUSES.includes(d.statusOfJudgment),
      );
      const scores = counted
        .map((d) => Number(d.evaluation?.finalScore))
        .filter((n) => Number.isFinite(n));
      const average = scores.length ? round2(scores.reduce((s, n) => s + n, 0) / scores.length) : null;
      const res = await col.updateMany(
        { _id: { $in: group.docs.map((d) => d._id) } },
        { $set: { finalAvgScore: average } },
      );
      updated += res.modifiedCount || 0;
    }
    const afterNull = await col.countDocuments({ finalAvgScore: { $eq: null } });
    console.log(`[${name}] applications=${groups.length}, docs updated=${updated}, finalAvgScore=null after=${afterNull}`);
  }

  await mongoose.disconnect();
  console.log("Backfill done.");
  process.exit(0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
