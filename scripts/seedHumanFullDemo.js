// تشغيل:
//   NODE_ENV=development MONGO_URL="mongodb+srv://USER:PASS@HOST/jaeza-system-test?retryWrites=true&w=majority" node scripts/seedHumanFullDemo.js
// مسح:
//   NODE_ENV=development MONGO_URL="mongodb+srv://USER:PASS@HOST/jaeza-system-test?retryWrites=true&w=majority" node scripts/seedHumanFullDemo.js --clean
//
// ملاحظة: DB name يجب أن يحتوي test/dev/local. لا يعمل على jaeza-system (production-ish).

const dns = require("dns");
dns.setServers(["8.8.8.8", "8.8.4.4"]);
require("dotenv").config();

const fs = require("fs");
const path = require("path");
const mongoose = require("mongoose");

const User = require("../models/global/User");
const Award = require("../models/global/Award");
const Prize = require("../models/global/Prize");
const Category = require("../models/global/Category");
const Application = require("../models/superiority/human/application");
const Evaluation = require("../models/superiority/human/evaluation");

const { COMMUNITY_ACTIVITY_TITLES } = require("../utils/communityActivities");
const { calculateHumanScores, buildEvaluation } = require("../controller/superiority/human/evaluation");
const { createEvaluationPdfBuffer } = require("../utils/evalutionPdf");

const AWARD_TITLE = "جائزة الجامعة للتفوق";
const CATEGORY_TITLE = "العلوم الإنسانية والتربوية والتجارية";
const PRIZE_TITLE = "جائزة الجامعة للتفوق";

const DEMO_EMAILS = [
  "demo.human.applicant@svu.edu.eg",
  "demo.human.judge@svu.edu.eg",
];

const SCENARIOS = [
  { key: "FULL", suffix: "FULL-001" },
  { key: "EMPTY", suffix: "EMPTY-001" },
  { key: "LIMITS", suffix: "LIMITS-001" },
];

function assertSafeDatabase() {
  if (process.env.NODE_ENV === "production") {
    throw new Error("رفض التشغيل: NODE_ENV=production");
  }
  if (!process.env.MONGO_URL) {
    throw new Error("MONGO_URL غير محدد");
  }
  const url = new URL(process.env.MONGO_URL);
  const dbName = decodeURIComponent((url.pathname || "").replace(/^\//, "").split("/")[0] || "");
  if (!dbName) {
    throw new Error("اسم قاعدة البيانات غير موجود في MONGO_URL");
  }
  if (!/(test|dev|local)/i.test(dbName)) {
    throw new Error(`رفض التشغيل: اسم قاعدة البيانات "${dbName}" لا يحتوي test/dev/local`);
  }
  return dbName;
}

function daysAgo(days) {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000);
}

function councilEntries(mode) {
  if (mode === "FULL") {
    return [
      { researchTitle: "بحث مجلس 1", journalTitle: "مجلة أ", publishDate: daysAgo(200), isSpecialized: true, councilRatingBand: "7" },
      { researchTitle: "بحث مجلس 2", journalTitle: "مجلة ب", publishDate: daysAgo(400), isSpecialized: true, councilRatingBand: "5-6" },
      { researchTitle: "بحث مجلس 3", journalTitle: "مجلة ج", publishDate: daysAgo(600), isSpecialized: false, councilRatingBand: "3-4" },
      { researchTitle: "بحث مجلس 4", journalTitle: "مجلة د", publishDate: daysAgo(800), isSpecialized: false, councilRatingBand: "1-2" },
      { researchTitle: "بحث مجلس 5", journalTitle: "مجلة هـ", publishDate: daysAgo(1000), isSpecialized: true, councilRatingBand: "7" },
    ];
  }
  if (mode === "LIMITS") {
    return Array.from({ length: 11 }, (_, i) => ({
      researchTitle: `بحث مجلس ${i + 1}`,
      journalTitle: `مجلة مجلس ${i + 1}`,
      publishDate: daysAgo(30 + i),
      isSpecialized: true,
      councilRatingBand: "7",
    }));
  }
  return [];
}

function intlEntries(mode) {
  if (mode === "FULL") {
    return [
      { researchTitle: "بحث دولي 1", journalTitle: "Journal A", publishDate: daysAgo(100), isSpecialized: true, quartile: "q1", researcherRole: "وحيد" },
      { researchTitle: "بحث دولي 2", journalTitle: "Journal B", publishDate: daysAgo(300), isSpecialized: true, quartile: "q2", researcherRole: "مراسل" },
      { researchTitle: "بحث دولي 3", journalTitle: "Journal C", publishDate: daysAgo(500), isSpecialized: false, quartile: "q3", researcherRole: "مشارك" },
      { researchTitle: "بحث دولي 4", journalTitle: "Journal D", publishDate: daysAgo(700), isSpecialized: false, quartile: "q4", researcherRole: "مشارك" },
      { researchTitle: "بحث دولي 5", journalTitle: "Journal E", publishDate: daysAgo(900), isSpecialized: true, quartile: "q1", researcherRole: "مراسل" },
    ];
  }
  if (mode === "LIMITS") {
    const recent = [];
    for (let i = 0; i < 8; i += 1) {
      recent.push({ researchTitle: `بحث دولي حد ${i + 1}`, journalTitle: `Journal L${i + 1}`, publishDate: daysAgo(30 + i), isSpecialized: true, quartile: "q1", researcherRole: "وحيد" });
    }
    return recent;
  }
  return [];
}

function fullCommunity() {
  return COMMUNITY_ACTIVITY_TITLES.map((title) => {
    if (title === "المشاركة في إعداد وتنفيذ البرامج الدراسية") return { title: [title], count: 2 };
    if (title === "المشاريع القومية") return { title: [title], count: 1 };
    if (title === "برامج ذات مردود مجتمعي") return { title: [title], count: 1 };
    if (title === "القوافل") return { title: [title], count: 2 };
    if (title === "عضوية لجان علمية بالجامعة أو خارجها") return { title: [title], count: 1 };
    if (title === "استشارات وخدمات مجتمعية") return { title: [title], count: 1 };
    if (title === "الاشتراك في جمعيات خيرية ومنظمات المجتمع المدني") return { title: [title], count: 1 };
    if (title === "مشاركة في أعمال إنسانية") return { title: [title], count: 1 };
    if (title === "المشاركة في أعمال الجودة") return { title: [title], count: 1 };
    if (title === "مدير وحدة الجودة بالكلية") return { title: [title], count: 1 };
    if (title === "رئيس معيار") return { title: [title], count: 1 };
    if (title === "عضو بأحد المعايير") return { title: [title], count: 2 };
    if (title === "الأنشطة الجامعية") return { title: [title], count: 3 };
    if (title === "أنشطة طلابية ومجتمعية") return { title: [title], count: 2 };
    if (title === "عضوية لجان ترقيات") return { title: [title], count: 1 };
    if (title === "مناصب إدارية") return { title: [title], count: 1, administrativePosition: "عميد كلية" };
    return { title: [title], count: 1 };
  });
}

function limitsCommunity() {
  const entries = COMMUNITY_ACTIVITY_TITLES
    .filter((title) => !["مدير وحدة الجودة بالكلية", "رئيس معيار", "عضو بأحد المعايير"].includes(title))
    .map((title) => {
      if (title === "المشاركة في إعداد وتنفيذ البرامج الدراسية") return { title: [title], count: 2 };
      if (title === "المشاريع القومية") return { title: [title], count: 2 };
      if (title === "برامج ذات مردود مجتمعي") return { title: [title], count: 2 };
      if (title === "القوافل") return { title: [title], count: 2 };
      if (title === "عضوية لجان علمية بالجامعة أو خارجها") return { title: [title], count: 1 };
      if (title === "استشارات وخدمات مجتمعية") return { title: [title], count: 1 };
      if (title === "الاشتراك في جمعيات خيرية ومنظمات المجتمع المدني") return { title: [title], count: 2 };
      if (title === "مشاركة في أعمال إنسانية") return { title: [title], count: 2 };
      if (title === "المشاركة في أعمال الجودة") return { title: [title], count: 1 };
      if (title === "الأنشطة الجامعية") return { title: [title], count: 3 };
      if (title === "أنشطة طلابية ومجتمعية") return { title: [title], count: 5 };
      if (title === "عضوية لجان ترقيات") return { title: [title], count: 1 };
      if (title === "مناصب إدارية") return { title: [title], count: 1, administrativePosition: "عميد كلية" };
      return { title: [title], count: 1 };
    });
  entries.push({ title: ["مدير وحدة الجودة بالكلية"], count: 2 });
  entries.push({ title: ["رئيس معيار"], count: 1 });
  entries.push({ title: ["عضو بأحد المعايير"], count: 2 });
  return entries;
}

function emptyCommunity() {
  return [];
}

function makeScientificActivity(mode) {
  if (mode === "EMPTY") return {};

  const awards = mode === "FULL"
    ? {
        isGlobal: { active: true, award: { active: true, count: 2, pdf: "/uploads/demo/awards-global.pdf" }, grants: { active: true, count: 1, pdf: "/uploads/demo/grants-global.pdf" }, patents: { active: true, count: 1, pdf: "/uploads/demo/patents-global.pdf" } },
        isRegional: { active: true, award: { active: true, count: 1, pdf: "/uploads/demo/awards-regional.pdf" }, grants: { active: true, count: 1, pdf: "/uploads/demo/grants-regional.pdf" } },
        isLocal: { active: true, award: { active: true, count: 1, pdf: "/uploads/demo/awards-local.pdf" } },
      }
    : {
        isGlobal: { active: true, award: { active: true, count: 3, pdf: "/uploads/demo/awards-global.pdf" } },
      };

  const body = mode === "FULL"
    ? { isInternational: { active: true, count: 1, pdf: "/uploads/demo/body-intl.pdf" }, isSpecial: { active: true, count: 1, pdf: "/uploads/demo/body-special.pdf" }, isLocal: { active: true, count: 1, pdf: "/uploads/demo/body-local.pdf" } }
    : { isInternational: { active: true, count: 3, pdf: "/uploads/demo/body-intl.pdf" }, isSpecial: { active: true, count: 3, pdf: "/uploads/demo/body-special.pdf" }, isLocal: { active: true, count: 2, pdf: "/uploads/demo/body-local.pdf" } };

  const conference = mode === "FULL"
    ? {
        isInternationalConference: { active: true, count: 1, pdf: "/uploads/demo/conf-intl.pdf" },
        isLocalConference: { active: true, count: 1, pdf: "/uploads/demo/conf-local.pdf" },
        isParticipatingConference: { active: true, count: 1, pdf: "/uploads/demo/conf-org.pdf" },
        isInternationalArtsExhibition: { active: true, count: 1, pdf: "/uploads/demo/exh-intl.pdf" },
        isLocalArtsExhibition: { active: true, count: 1, pdf: "/uploads/demo/exh-local.pdf" },
      }
    : {
        isInternationalConference: { active: true, count: 5, pdf: "/uploads/demo/conf-intl.pdf" },
      };

  const thesisCount = mode === "FULL" ? 4 : 12;

  const publishedWorks = mode === "FULL"
    ? [{ scope: "international", pdf: "/uploads/demo/work-intl-1.pdf" }, { scope: "international", pdf: "/uploads/demo/work-intl-2.pdf" }, { scope: "local", pdf: "/uploads/demo/work-local.pdf" }]
    : [{ scope: "international" }, { scope: "international" }, { scope: "international" }, { scope: "international" }];

  const reviewActivities = mode === "FULL"
    ? { isInternational: { active: true, count: 1, pdf: "/uploads/demo/review-intl.pdf" }, isThesis: { active: true, count: 1, pdf: "/uploads/demo/review-thesis.pdf" }, isBook: { active: true, count: 1, pdf: "/uploads/demo/review-book.pdf" } }
    : { isInternational: { active: true, count: 3, pdf: "/uploads/demo/review-intl.pdf" } };

  const fundedResearch = mode === "FULL"
    ? { isMain: { active: true, count: 1, pdf: "/uploads/demo/funded-main.pdf" }, isParticipant: { active: true, count: 1, pdf: "/uploads/demo/funded-participant.pdf" } }
    : { isMain: { active: true, count: 2, pdf: "/uploads/demo/funded-main.pdf" } };

  const communityActivities = mode === "FULL" ? fullCommunity() : limitsCommunity();
  const administrativePositions = mode === "FULL"
    ? [{ title: ["عميد كلية"], pdf: "/uploads/demo/admin-dean.pdf" }, { title: ["رئيس قسم"], pdf: "/uploads/demo/admin-dept.pdf" }]
    : [{ title: ["رئيس جامعة"], pdf: "/uploads/demo/admin-president.pdf" }, { title: ["عميد كلية"], pdf: "/uploads/demo/admin-dean.pdf" }, { title: ["رئيس قسم"], pdf: "/uploads/demo/admin-dept.pdf" }];

  return {
    awardsGrantsPatents: awards,
    scientificBodyMembership: body,
    conferenceParticipation: conference,
    thesisSupervision: { isSupervised: { active: true, count: thesisCount, pdf: "/uploads/demo/thesis.pdf" } },
    publishedWorks,
    reviewActivities,
    fundedResearch,
    academicActivities: {
      thesisSupervision: { isSupervised: { active: true, count: thesisCount, pdf: "/uploads/demo/thesis-academic.pdf" } },
      publishedWorks,
      reviewActivities,
      bookTranslation: { count: 1, pdf: "/uploads/demo/translation.pdf" },
    },
    communityActivities,
    administrativePositions,
  };
}

function expected(mode) {
  if (mode === "EMPTY") {
    return {
      sectionA: 0,
      sectionB: { total: 0, publicationTierScore: 0, researchRoleScore: 0 },
      sectionC: { total: 0, blocks: { block1: 0, block2: 0, block3: 0, block4: 0, block5: 0, block6: 0 }, block6Raw: 0 },
      final: 0,
    };
  }
  if (mode === "FULL") {
    return {
      sectionA: 12.5,
      sectionB: { total: 11.5, publicationTierScore: 10, researchRoleScore: 1.5 },
      sectionC: { total: 32.5, blocks: { block1: 5, block2: 2.5, block3: 3, block4: 2, block5: 5, block6: 15 }, block6Raw: 29 },
      final: 56.5,
    };
  }
  return {
    sectionA: 40,
    sectionB: { total: 20, publicationTierScore: 16, researchRoleScore: 4 },
    sectionC: { total: 40, blocks: { block1: 5, block2: 5, block3: 5, block4: 5, block5: 5, block6: 15 }, block6Raw: 37 },
    final: 100,
  };
}

function formatNumber(value) {
  if (value === null || value === undefined) return "—";
  return Number(value).toLocaleString("en-US", { maximumFractionDigits: 2 });
}

function compare(label, expectedValue, actualValue, mismatches) {
  const ok = Math.abs(expectedValue - actualValue) < 1e-9;
  console.log(`${label.padEnd(46)} expected=${formatNumber(expectedValue).padStart(8)} actual=${formatNumber(actualValue).padStart(8)} ${ok ? "MATCH" : "MISMATCH"}`);
  if (!ok) {
    mismatches.push({ label, expected: expectedValue, actual: actualValue, diff: actualValue - expectedValue });
  }
}

function actualBlocks(sa) {
  const num = (v) => (typeof v === "number" ? v : 0);
 const b1 = Math.min(num(sa.awardsGrantsPatents), 7);
const b2 = Math.min(num(sa.scientificBodyMembership), 7);
const b3 = Math.min(num(sa.conferenceParticipation), 7);
const b4 = Math.min(num(sa.thesisSupervision), 7);
const b5 = Math.min(num(sa.combinedGroupScore), 7);
  const b6Raw = num(sa.studyPrograms) + num(sa.nationalProjects) + num(sa.caravansConsultations) + num(sa.communityPrograms) +
    num(sa.charitableAssociations) + num(sa.publicServiceWorks) + num(sa.qualityActivities) + num(sa.studentCommunityActivities) +
    num(sa.administrativePositions);
  const b6 = Math.min(b6Raw, 10);
  return { b1, b2, b3, b4, b5, b6, b6Raw, sum: b1 + b2 + b3 + b4 + b5 + b6 };
}

async function cleanDemo() {
  const apps = await Application.find({ referenceCode: /^DEMO-/ }).select("_id").lean();
  const appIds = apps.map((app) => app._id);
  const evalResult = await Evaluation.deleteMany({ application: { $in: appIds } });
  const appResult = await Application.deleteMany({ _id: { $in: appIds } });
  const userResult = await User.deleteMany({ email: { $regex: /^demo\.human\./i } });
  const awardResult = await Award.deleteMany({ title: /^DEMO-/ });

  const outDir = path.join(process.cwd(), "generated-files", "superiority", "human");
  let pdfCount = 0;
  if (fs.existsSync(outDir)) {
    for (const name of fs.readdirSync(outDir)) {
      if (/DEMO-/i.test(name)) {
        fs.unlinkSync(path.join(outDir, name));
        pdfCount += 1;
      }
    }
  }

  console.log("CLEAN:");
  console.log(`  evaluations deleted: ${evalResult.deletedCount}`);
  console.log(`  applications deleted: ${appResult.deletedCount}`);
  console.log(`  users deleted: ${userResult.deletedCount}`);
  console.log(`  demo awards deleted: ${awardResult.deletedCount}`);
  console.log(`  demo pdf files deleted: ${pdfCount}`);
}

async function getOrCreateAward() {
  const prize = (await Prize.findOne({ title: PRIZE_TITLE })) || (await Prize.create({ title: PRIZE_TITLE }));
  const category = (await Category.findOne({ type: prize._id, title: CATEGORY_TITLE })) ||
    (await Category.create({ type: prize._id, title: CATEGORY_TITLE }));
  let award = await Award.findOne({ type: prize._id, category: category._id });
  if (!award) {
    award = await Award.create({
      title: "DEMO-جائزة الجامعة للتفوق - العلوم الإنسانية 2026",
      type: prize._id,
      category: category._id,
      description: "Award created by seedHumanFullDemo.js for local testing",
      startDate: new Date("2026-01-01"),
      endDate: new Date("2027-03-01"),
      status: "open",
      isActive: true,
    });
  }
  return award;
}

async function getOrCreateUser(email, fullName, role, nid) {
  let user = await User.findOne({ email });
  if (!user) {
    user = await User.create({
      email,
      password: "DemoPass123!",
      fullName,
      role,
      scientificDegree: "استاذ",
      NID: nid,
      isActive: true,
      isVerified: true,
    });
  }
  return user;
}

function makeApplicationData(mode, award, applicant, judge) {
  const referenceCode = `DEMO-HUMAN-${mode}-${Date.now()}`;
  const council = councilEntries(mode);
  const intl = intlEntries(mode);
  const scientificActivity = makeScientificActivity(mode);

  return {
    awardId: award._id,
    applicantId: applicant._id,
    preciseSpecialization: mode === "EMPTY" ? null : "التاريخ - تربية",
    status: "pending",
    judgmentIds: [judge._id],
    judgmentsBy: [],
    referenceCode,
    internationalPublishing: { hIndex: mode === "EMPTY" ? 0 : 12, citations: mode === "EMPTY" ? 0 : 340 },
    councilApprovedResearch: council,
    internationalResearchEvaluation: intl,
    scientificActivity,
  };
}

function printScenario(name, expectedValue, actualValue) {
  const rows = [
    ["قسم أ", expectedValue.sectionA, actualValue.sectionA],
    ["قسم ب (الإجمالي)", expectedValue.sectionB.total, actualValue.sectionB.total],
    ["ب: publicationTierScore", expectedValue.sectionB.publicationTierScore, actualValue.sectionB.publicationTierScore],
    ["ب: researchRoleScore", expectedValue.sectionB.researchRoleScore, actualValue.sectionB.researchRoleScore],
    ["ج: الإجمالي", expectedValue.sectionC.total, actualValue.sectionC.total],
    ["ج: بلوك 1", expectedValue.sectionC.blocks.block1, actualValue.sectionC.blocks.block1],
    ["ج: بلوك 2", expectedValue.sectionC.blocks.block2, actualValue.sectionC.blocks.block2],
    ["ج: بلوك 3", expectedValue.sectionC.blocks.block3, actualValue.sectionC.blocks.block3],
    ["ج: بلوك 4", expectedValue.sectionC.blocks.block4, actualValue.sectionC.blocks.block4],
    ["ج: بلوك 5", expectedValue.sectionC.blocks.block5, actualValue.sectionC.blocks.block5],
    ["ج: بلوك 6 (قبل القص)", expectedValue.sectionC.block6Raw, actualValue.sectionC.block6Raw],
    ["ج: بلوك 6 (بعد القص)", expectedValue.sectionC.blocks.block6, actualValue.sectionC.blocks.block6],
    ["الإجمالي النهائي", expectedValue.final, actualValue.final],
  ];

  console.log(`\n===== ${name} =====`);
  console.log("البند".padEnd(34) + "المتوقع".padStart(10) + "الفعلي".padStart(10) + "  الحالة");
  const mismatches = [];
  for (const [label, exp, act] of rows) {
    const ok = Math.abs(exp - act) < 1e-9;
    console.log(`${label.padEnd(34)} ${String(exp).padStart(10)} ${String(act).padStart(10)}  ${ok ? "MATCH" : "MISMATCH"}`);
    if (!ok) mismatches.push({ label, expected: exp, actual: act, diff: act - exp });
  }
  if (mismatches.length) {
    console.log("الفروقات:");
    for (const m of mismatches) {
      console.log(`  ${m.label}: expected=${m.expected}, actual=${m.actual}, diff=${m.diff}`);
    }
  }
  return mismatches;
}

async function main() {
  const dbName = assertSafeDatabase();
  await mongoose.connect(process.env.MONGO_URL);
  console.log(`Connected to MongoDB database: ${dbName}`);

  const cleanOnly = process.argv.includes("--clean");
  await cleanDemo();
  if (cleanOnly) {
    await mongoose.disconnect();
    console.log("Clean completed");
    return;
  }

  const award = await getOrCreateAward();
  const applicant = await getOrCreateUser("demo.human.applicant@svu.edu.eg", "Demo Human Applicant", "applicant", "12345678901234");
  const judge = await getOrCreateUser("demo.human.judge@svu.edu.eg", "Demo Human Judge", "judge", "12345678901235");

  const results = [];
  const allMismatches = [];

  for (const scenario of SCENARIOS) {
    const appData = makeApplicationData(scenario.key, award, applicant, judge);
    const app = await Application.create(appData);

    const computed = calculateHumanScores(app);
    const evaluationData = buildEvaluation({
      councilApprovedResearchScore: computed.councilApprovedResearchScore,
      internationalResearchEvaluationScore: computed.internationalResearchEvaluationScore,
      scientificActivity: computed.scientificActivity,
    });

    const evaluation = await Evaluation.create({
      awardId: award._id,
      applicantId: applicant._id,
      judgmentId: judge._id,
      application: app._id,
      evaluation: evaluationData,
      statusOfJudgment: "قيد المراجعة",
    });

    const sa = evaluation.evaluation.scientificActivity || {};
    const blocks = actualBlocks(sa);
    const actual = {
      sectionA: evaluation.evaluation.councilApprovedResearchScore,
      sectionB: {
        total: evaluation.evaluation.internationalResearchEvaluationScore.total,
        publicationTierScore: evaluation.evaluation.internationalResearchEvaluationScore.publicationTierScore,
        researchRoleScore: evaluation.evaluation.internationalResearchEvaluationScore.researchRoleScore,
      },
      sectionC: {
        total: evaluation.evaluation.scientificActivityTotal,
        blocks: {
          block1: blocks.b1,
          block2: blocks.b2,
          block3: blocks.b3,
          block4: blocks.b4,
          block5: blocks.b5,
          block6: blocks.b6,
        },
        block6Raw: blocks.b6Raw,
      },
      final: evaluation.evaluation.finalScore,
    };

    const exp = expected(scenario.key);
    const mismatches = printScenario(scenario.key, exp, actual);
    allMismatches.push(...mismatches.map((m) => ({ scenario: scenario.key, ...m })));

    let pdfPath = null;
    let pdfSize = null;
    let pdfError = null;
    try {
      const { buffer, filename } = await createEvaluationPdfBuffer({
        applicationId: app._id,
        user: judge,
        prizeKey: "Superiority",
      });
      const outDir = path.join(process.cwd(), "generated-files", "superiority", "human");
      fs.mkdirSync(outDir, { recursive: true });
      const fullPath = path.join(outDir, filename);
      fs.writeFileSync(fullPath, buffer);
      pdfPath = fullPath;
      pdfSize = buffer.length;
    } catch (err) {
      pdfError = err && err.message ? err.message : String(err);
    }

    results.push({
      scenario: scenario.key,
      applicationId: app._id,
      referenceCode: app.referenceCode,
      evaluationId: evaluation._id,
      pdfPath,
      pdfSize,
      pdfError,
    });
  }

  console.log("\n===== DEMO SUMMARY =====");
  for (const r of results) {
    console.log(`Scenario: ${r.scenario}`);
    console.log(`  Application ID: ${r.applicationId}`);
    console.log(`  Reference code: ${r.referenceCode}`);
    console.log(`  Evaluation ID: ${r.evaluationId}`);
    if (r.pdfPath) {
      console.log(`  PDF: ${r.pdfPath} (${r.pdfSize} bytes)`);
    } else {
      console.log(`  PDF: not generated (${r.pdfError})`);
    }
  }
  console.log("\nJudge login:");
  console.log("  Email: demo.human.judge@svu.edu.eg");
  console.log("  Password: DemoPass123!");
  console.log("\nPDF endpoints (with judge auth):");
  for (const r of results) {
    console.log(`  ${r.scenario}: /api/superiority/human/${r.applicationId}/judge-pdf`);
  }

  await mongoose.disconnect();
  console.log("Done");

  if (allMismatches.length) {
    console.log("\nMISMATCH DETAILS:");
    for (const m of allMismatches) {
      console.log(`  ${m.scenario} / ${m.label}: expected=${m.expected}, actual=${m.actual}, diff=${m.diff}`);
    }
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error("Error:", err && err.message ? err.message : err);
  if (err && err.stack) console.error(err.stack);
  process.exit(1);
});