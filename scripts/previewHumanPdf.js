"use strict";
require("dotenv").config();
const fs = require("fs");
const path = require("path");
const mongoose = require("mongoose");

require("../models/superiority/human/application");
require("../models/superiority/human/evaluation");
require("../models/global/Report");
require("../models/global/User");
require("../models/global/Award");
require("../models/global/Author");
require("../models/global/College");
require("../models/global/Department");
require("../models/global/Category");


const { createEvaluationPdfBuffer, buildEvaluationHtml } = require("../utils/evaluationPdf");
const { calculateHumanScores, buildEvaluation } = require("../controller/superiority/human/evaluation");

(async () => {
  await mongoose.connect(process.env.MONGO_URL || process.env.MONGODB_URI || process.env.MONGO_URI);
  const dbName = mongoose.connection.name || "";
  if (!/test|dev|local/i.test(dbName)) {
    console.error(`REFUSED: db "${dbName}" has no test/dev/local`);
    process.exit(1);
  }
  console.log("Connected:", dbName);

  const App = mongoose.models.SuperiorityApplicationHumanSector;
  const app = await App.findOne().sort({ createdAt: -1 }).lean();
  if (!app) throw new Error("No human applications. Run the seed first.");
  console.log("Application:", String(app._id), app.referenceCode);

  const outDir = path.join(__dirname, "../generated-files/superiority/human");
  fs.mkdirSync(outDir, { recursive: true });

  // تقييم محسوب حالًا من بيانات الطلب — عشان المعاينة ميبقاش فيها درجات قديمة مخزّنة
  const freshEvaluation = buildEvaluation({ ...calculateHumanScores(app) });
  console.log(
    "fresh scores: A =", freshEvaluation.councilApprovedResearchScore + freshEvaluation.internationalResearchEvaluationScore.total,
    "| B =", freshEvaluation.scientificActivityTotal,
    "| finalScore =", freshEvaluation.finalScore,
  );

  // users وهميين في الذاكرة (مش بيتحفظوا في الـ DB)
  const targets = [
    { kind: "supervisor", user: { _id: new mongoose.Types.ObjectId(), role: "supervisor", fullName: "مشرف تجريبي" } },
  ];

  // المحكّم: نستخدم المحكّم المعيّن على الطلب لو موجود
  const assigned = (app.judgmentIds || [])[0] || (app.judges || [])[0]?.judge;
  if (assigned) {
    targets.push({
      kind: "judge",
      user: { _id: assigned._id || assigned, role: "judge", fullName: "محكّم تجريبي" },
    });
  }
  console.log("targets:", targets.map((t) => t.kind).join(", "));

  for (const { kind, user } of targets) {
    try {
      const params = {
        applicationId: String(app._id),
        user,
        prizeKey: "Superiority",
        evaluationOverride: freshEvaluation,
      };
      // صف الإجمالي من نفس الـ HTML اللي بيتطبع في الـ PDF
      const { html } = await buildEvaluationHtml(params);
      const totalRow = html.match(/<tr class="total">[\s\S]*?<\/tr>/);
      const cells = totalRow ? totalRow[0].replace(/<[^>]+>/g, "|").split("|").map((s) => s.trim()).filter(Boolean) : [];
      console.log(`total row (${kind}): ${cells.join(" | ")}`);
      const { buffer, filename } = await createEvaluationPdfBuffer(params);
      const file = path.join(outDir, `preview-${kind}.pdf`);
      fs.writeFileSync(file, buffer);
      console.log(`OK ${kind}: ${file} (${buffer.length} bytes) - ${filename}`);
    } catch (err) {
      console.error(`FAIL ${kind}:`, err.message);
    }
  }
  await mongoose.disconnect();
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
