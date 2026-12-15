#!/usr/bin/env node
/**
 * ترحيل تقييمات جائزة الجامعة التشجيعية في العلوم (encouraging/general)
 * إلى نموذج «استمارة تقييم لنيل جائزة الجامعة التشجيعية في العلوم»:
 *   أ النشر العلمي 35 + ب التقييم العلمي للبحوث الدولية 35
 *   (quartileScore بسقف 25 = Q1..Q4 بـ 5/4/3/2، وresearchRoleScore بسقف 10
 *    = وحيد 2 / مراسل 1 / مشارك 0.5) + ج النشاط 30 = 100.
 *
 * الاستخدام:
 *   node scripts/migrate-encouraging-scientific-evaluation.js            # Dry-run (تقرير فقط)
 *   node scripts/migrate-encouraging-scientific-evaluation.js --apply    # كتابة فعلية
 *   node scripts/migrate-encouraging-scientific-evaluation.js --apply --force
 *       # تشمل التقييمات المقفولة (lockedByJudgeAt)
 *
 * القواعد:
 *  - لو فيه researchScores: quartileScore = min(25, مجموع researchScore)،
 *    وresearchRoleScore = min(10, مجموع researcherRoleScore)، وإعادة حساب النهائي.
 *  - لو مفيش صفوف: تُشتق الصفوف من application.researches (quartile + researcherRole)
 *    بالجدول الرسمي، وتُحفظ القيم القديمة في legacyQuartileScore وlegacyResearchRoleScore.
 *  - أدوار قديمة (first_author/other): تتحول لـco_author (0.5) مع flag في التقرير
 *    لكل صف (needsReview)؛ لا يوجد حقل عدد مؤلفين في البحث، فلو كان وحيدًا فعليًا
 *    يلزم تحويله يدويًا لـsole_author (2) وتسجيله في التقرير.
 *  - التقييم المقفول لا يُلمس من غير --force، وكل تغيير يُسجل في التقرير/التدقيق المطبوع.
 *  - لا يُحذف أي حقل من الـschema في نفس الـdeploy.
 */

require("dotenv").config();
const mongoose = require("mongoose");

const REASON = "ترحيل إلى استمارة التشجيعية في العلوم";
const PAPER = {
  quartilePoints: { q1: 5, q2: 4, q3: 3, q4: 2 },
  rolePoints: { sole_author: 2, corresponding_author: 1, co_author: 0.5 },
  maxPapers: 5,
};
const QUARTILE_CAP = 25;
const ROLE_CAP = 10;
const ACTIVITY_CAP = 30;
const FINAL_CAP = 100;

const round2 = (value) => Math.round((Number(value) || 0) * 100) / 100;
const clamp = (value, max) => Math.min(Math.max(Number(value) || 0, 0), max);

const mapRole = (role) => {
  if (role === "sole_author" || role === "corresponding_author" || role === "co_author") {
    return { role, legacy: false };
  }
  // قيم النموذج القديم: first_author وother تُعامل كمشارك (0.5) مع مراجعة يدوية.
  return { role: "co_author", legacy: true };
};

const planEvaluation = (evaluation = {}, application = null) => {
  const ev = evaluation && typeof evaluation === "object" ? evaluation : {};
  const research = ev.internationalResearchEvaluationScore || {};
  const legacyQuartileScore =
    typeof research.quartileScore === "number" ? research.quartileScore : null;
  const legacyResearchRoleScore =
    typeof research.researchRoleScore === "number" ? research.researchRoleScore : null;

  const flags = [];
  let rows = [];
  let source;

  if (Array.isArray(ev.researchScores) && ev.researchScores.length > 0) {
    source = "researchScores";
    rows = ev.researchScores.slice(0, PAPER.maxPapers).map((row) => ({
      researchId: row?.researchId ? String(row.researchId) : undefined,
      researchScore: clamp(row?.researchScore ?? 0, 5),
      researcherRoleScore: clamp(row?.researcherRoleScore ?? 0, 2),
      note: row?.note || "",
    }));
  } else if (Array.isArray(application?.researches) && application.researches.length > 0) {
    source = "application.researches";
    rows = application.researches.slice(0, PAPER.maxPapers).map((entry, idx) => {
      const quartile = String(entry?.quartile || "").toLowerCase();
      const researchScore = PAPER.quartilePoints[quartile] ?? 0;
      const { role, legacy } = mapRole(entry?.researcherRole);
      if (legacy) {
        flags.push(
          `بحث ${idx + 1}: دور قديم (${entry?.researcherRole}) حُوّل لـco_author (0.5) — needsReview: تحقق إن كان المتقدم مؤلفًا وحيدًا فعلًا فيتحول لـsole_author (2)`,
        );
      }
      return {
        researchId: entry?._id ? String(entry._id) : undefined,
        researchScore,
        researcherRoleScore: PAPER.rolePoints[role] ?? 0,
        note: "",
      };
    });
  } else {
    source = "none";
    // بلا صفوف ولا أبحاث: تُكبس القيم القديمة بسقفي النموذج الجديد وتُحفظ القديمة.
    rows = [];
  }

  const quartileScore =
    source === "none"
      ? round2(clamp(legacyQuartileScore ?? 0, QUARTILE_CAP))
      : round2(clamp(rows.reduce((s, r) => s + r.researchScore, 0), QUARTILE_CAP));
  const researchRoleScore =
    source === "none"
      ? round2(clamp(legacyResearchRoleScore ?? 0, ROLE_CAP))
      : round2(clamp(rows.reduce((s, r) => s + r.researcherRoleScore, 0), ROLE_CAP));

  const activity = ev.scientificActivity || {};
  const activityTotal = round2(
    clamp(
      typeof activity.total === "number"
        ? activity.total
        : Object.values(activity).reduce((sum, v) => sum + (Number(v) || 0), 0),
      ACTIVITY_CAP,
    ),
  );
  const scip = ev.scipScore || {};
  const scipTotal = round2(
    clamp(
      typeof scip.total === "number"
        ? scip.total
        : (Number(scip.hindexScore) || 0) + (Number(scip.citationsScore) || 0),
      35,
    ),
  );
  const researchTotal = round2(clamp(quartileScore + researchRoleScore, 35));
  const finalScore = round2(clamp(scipTotal + researchTotal + activityTotal, FINAL_CAP));

  return {
    rows,
    source,
    flags,
    quartileScore,
    researchRoleScore,
    researchTotal,
    scipTotal,
    activityTotal,
    finalScore,
    legacyQuartileScore,
    legacyResearchRoleScore,
  };
};

const isAlreadyMigrated = (evaluation = {}, plan) => {
  const research = evaluation.internationalResearchEvaluationScore || {};
  return (
    Array.isArray(evaluation.researchScores) &&
    evaluation.researchScores.length > 0 &&
    round2(research.quartileScore ?? 0) === plan.quartileScore &&
    round2(research.researchRoleScore ?? 0) === plan.researchRoleScore &&
    round2(evaluation.finalScore ?? 0) === plan.finalScore &&
    research.legacyQuartileScore !== undefined
  );
};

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

  const Evaluation = require("../models/encouraging/general/evaluation");
  const Application = require("../models/encouraging/general/application");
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
    const application = doc.application
      ? await Application.findById(doc.application).lean()
      : null;
    const plan = planEvaluation(evaluation, application);
    const before = {
      quartileScore: evaluation.internationalResearchEvaluationScore?.quartileScore ?? null,
      researchRoleScore:
        evaluation.internationalResearchEvaluationScore?.researchRoleScore ?? null,
      finalScore: evaluation.finalScore ?? null,
      myFinalScore: doc.myFinalScore ?? null,
    };

    if (isAlreadyMigrated(evaluation, plan)) {
      skippedCurrent += 1;
      continue;
    }

    const locked = Boolean(doc.lockedByJudgeAt);
    console.log(
      `[${doc._id}] ${locked ? "مقفول — " : ""}قبل: ${JSON.stringify(before)} ← ` +
        `بعد: ربع=${plan.quartileScore} (قديم ${plan.legacyQuartileScore})، ` +
        `دور=${plan.researchRoleScore} (قديم ${plan.legacyResearchRoleScore})، ` +
        `قسم ب=${plan.researchTotal}، إجمالي=${plan.finalScore} ` +
        `(مصدر الصفوف: ${plan.source}) — ${REASON}`,
    );
    for (const flag of plan.flags) console.log(`  ⚠ ${flag}`);

    if (locked && !force) {
      skippedLocked += 1;
      console.log(`  ↪ تخطي: التقييم مقفول (lockedByJudgeAt) ويحتاج --force`);
      continue;
    }
    if (!apply) continue;

    const stored = await Evaluation.findById(doc._id);
    if (!stored) continue;
    const ev = stored.evaluation;
    if (!ev.internationalResearchEvaluationScore) ev.internationalResearchEvaluationScore = {};
    const target = ev.internationalResearchEvaluationScore;
    if (target.legacyQuartileScore === undefined || target.legacyQuartileScore === null) {
      target.legacyQuartileScore = plan.legacyQuartileScore;
    }
    if (target.legacyResearchRoleScore === undefined || target.legacyResearchRoleScore === null) {
      target.legacyResearchRoleScore = plan.legacyResearchRoleScore;
    }
    target.quartileScore = plan.quartileScore;
    target.researchRoleScore = plan.researchRoleScore;
    target.total = plan.researchTotal;
    ev.researchScores = plan.rows;
    if (ev.scientificActivity) ev.scientificActivity.total = plan.activityTotal;
    if (ev.scipScore) ev.scipScore.total = plan.scipTotal;
    ev.finalScore = plan.finalScore;
    stored.myFinalScore = plan.finalScore;
    stored.markModified("evaluation");
    await stored.save();
    migrated += 1;
  }

  console.log(
    `النتيجة (${REASON}): تم ترحيل ${migrated}، تُرك مقفول ${skippedLocked}، ` +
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

module.exports = { planEvaluation, isAlreadyMigrated, REASON, PAPER };
