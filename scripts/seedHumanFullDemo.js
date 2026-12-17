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
const { buildEvaluation } = require("../controller/superiority/human/evaluation");
const { COUNCIL_TABLE, INTERNATIONAL_TABLE } = require("../utils/superiority/human/scoring");
// ملاحظة: createEvaluationPdfBuffer تُحمَّل كسولًا داخل الحلقة (require داخل try)
// حتى لا يمنع تشغيل المتصفح/Puppeteer نجاح البذر نفسه.

const AWARD_TITLE = "جائزة الجامعة للتفوق";
const CATEGORY_TITLE = "العلوم الإنسانية والتربوية والتجارية";
const PRIZE_TITLE = "جائزة الجامعة للتفوق";

const DEMO_EMAILS = [
  "demo.human.applicant@svu.edu.eg",
  "demo.human.judge@svu.edu.eg",
  "demo.human.admin@svu.edu.eg",
  "demo.human.supervisor@svu.edu.eg",
];

// كل سيناريو = طلب ديمو بحالة مختلفة (draft / pending / under_review / evaluated)
// mode: شكل البيانات (أبحاث/أنشطة) — FULL أو LIMITS (عند الحدود) أو EMPTY.
const SCENARIOS = [
  { key: "FULL", suffix: "FULL-001", mode: "FULL", status: "evaluated", createEvaluation: true },
  { key: "LIMITS", suffix: "LIMITS-001", mode: "LIMITS", status: "under_review", createEvaluation: true },
  { key: "PENDING", suffix: "PENDING-001", mode: "FULL", status: "pending", createEvaluation: false },
  { key: "EMPTY", suffix: "EMPTY-001", mode: "EMPTY", status: "draft", createEvaluation: false },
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

// الحقول المطلوبة في subschemas/superiority/human/{councilResearch,internationalResearch}.js
// (إلزامية ما لم تكن الحالة draft) — تُستكمل هنا لكل بحث حتى يمرّ التحقق لأي حالة غير draft.
function councilEntry(index, base) {
  return {
    journalUrl: `https://example.org/journals/council-${index}`,
    researchUrl: `https://example.org/research/council-${index}`,
    journal_ISSN: `1234-567${index}`,
    pageCountFrom: `${1 + index * 10}`,
    pageCountTo: `${20 + index * 10}`,
    DOIFactor: `10.1000/demo.council.${index}`,
    impactFactor: Number((2.5 + index * 0.3).toFixed(1)),
    file: `/uploads/demo/council-${index}.pdf`,
    ...base,
  };
}

function intlEntry(index, base) {
  return {
    journalUrl: `https://example.org/journals/intl-${index}`,
    researchUrl: `https://example.org/research/intl-${index}`,
    journal_ISSN: `2345-678${index}`,
    pageCountFrom: `${1 + index * 12}`,
    pageCountTo: `${24 + index * 12}`,
    DOIFactor: `10.1000/demo.intl.${index}`,
    impactFactor: Number((3.1 + index * 0.4).toFixed(1)),
    isScopusIndexed: true,
    file: `/uploads/demo/intl-${index}.pdf`,
    ...base,
  };
}

function councilEntries(mode) {
  if (mode === "FULL") {
    return [
      councilEntry(1, { researchTitle: "بحث مجلس 1", journalTitle: "مجلة أ", publishDate: daysAgo(200), isSpecialized: true, councilRatingBand: "7" }),
      councilEntry(2, { researchTitle: "بحث مجلس 2", journalTitle: "مجلة ب", publishDate: daysAgo(400), isSpecialized: true, councilRatingBand: "5-6" }),
      councilEntry(3, { researchTitle: "بحث مجلس 3", journalTitle: "مجلة ج", publishDate: daysAgo(600), isSpecialized: false, councilRatingBand: "3-4" }),
      councilEntry(4, { researchTitle: "بحث مجلس 4", journalTitle: "مجلة د", publishDate: daysAgo(800), isSpecialized: false, councilRatingBand: "1-2" }),
      councilEntry(5, { researchTitle: "بحث مجلس 5", journalTitle: "مجلة هـ", publishDate: daysAgo(1000), isSpecialized: true, councilRatingBand: "7" }),
    ];
  }
  if (mode === "LIMITS") {
    return Array.from({ length: 11 }, (_, i) =>
      councilEntry(i + 1, {
        researchTitle: `بحث مجلس ${i + 1}`,
        journalTitle: `مجلة مجلس ${i + 1}`,
        publishDate: daysAgo(30 + i),
        isSpecialized: true,
        councilRatingBand: "7",
      }),
    );
  }
  return [];
}

function intlEntries(mode) {
  if (mode === "FULL") {
    return [
      intlEntry(1, { researchTitle: "بحث دولي 1", journalTitle: "Journal A", publishDate: daysAgo(100), isSpecialized: true, quartile: "q1", researcherRole: "وحيد" }),
      intlEntry(2, { researchTitle: "بحث دولي 2", journalTitle: "Journal B", publishDate: daysAgo(300), isSpecialized: true, quartile: "q2", researcherRole: "مراسل" }),
      intlEntry(3, { researchTitle: "بحث دولي 3", journalTitle: "Journal C", publishDate: daysAgo(500), isSpecialized: false, quartile: "q3", researcherRole: "مشارك" }),
      intlEntry(4, { researchTitle: "بحث دولي 4", journalTitle: "Journal D", publishDate: daysAgo(700), isSpecialized: false, quartile: "q4", researcherRole: "مشارك" }),
      intlEntry(5, { researchTitle: "بحث دولي 5", journalTitle: "Journal E", publishDate: daysAgo(900), isSpecialized: true, quartile: "q1", researcherRole: "مراسل" }),
    ];
  }
  if (mode === "LIMITS") {
    const recent = [];
    for (let i = 0; i < 8; i += 1) {
      recent.push(intlEntry(i + 1, { researchTitle: `بحث دولي حد ${i + 1}`, journalTitle: `Journal L${i + 1}`, publishDate: daysAgo(30 + i), isSpecialized: true, quartile: "q1", researcherRole: "وحيد" }));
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
    if (title === "المشاركة في الأعمال الإنشائية") return { title: [title], count: 1 };
    if (title === "المشاركة في أعمال الجودة") return { title: [title], count: 1 };
    if (title === "مدير وحدة الجودة بالكلية") return { title: [title], count: 1 };
    if (title === "رئيس معيار") return { title: [title], count: 1 };
    if (title === "عضو بأحد المعايير") return { title: [title], count: 2 };
    if (title === "الأنشطة الجامعية") return { title: [title], count: 3 };
    if (title === "أنشطة طلابية ومجتمعية") return { title: [title], count: 2 };
    if (title === "عضوية لجان ترقيات") return { title: [title], count: 1 };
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
      if (title === "المشاركة في الأعمال الإنشائية") return { title: [title], count: 2 };
      if (title === "المشاركة في أعمال الجودة") return { title: [title], count: 1 };
      if (title === "الأنشطة الجامعية") return { title: [title], count: 3 };
      if (title === "أنشطة طلابية ومجتمعية") return { title: [title], count: 5 };
      if (title === "عضوية لجان ترقيات") return { title: [title], count: 1 };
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

  // ملاحظة: اسم حقل الملف في الـsubschemas هو `file` (itemFlag.js) لا `pdf`.
  const awards = mode === "FULL"
    ? {
        isGlobal: { active: true, award: { active: true, count: 2, file: "/uploads/demo/awards-global.pdf" }, grants: { active: true, count: 1, file: "/uploads/demo/grants-global.pdf" }, patents: { active: true, count: 1, file: "/uploads/demo/patents-global.pdf" } },
        isRegional: { active: true, award: { active: true, count: 1, file: "/uploads/demo/awards-regional.pdf" }, grants: { active: true, count: 1, file: "/uploads/demo/grants-regional.pdf" } },
        isLocal: { active: true, award: { active: true, count: 1, file: "/uploads/demo/awards-local.pdf" } },
      }
    : {
        isGlobal: { active: true, award: { active: true, count: 3, file: "/uploads/demo/awards-global.pdf" } },
      };

  const body = mode === "FULL"
    ? { isInternational: { active: true, count: 1, file: "/uploads/demo/body-intl.pdf" }, isSpecial: { active: true, count: 1, file: "/uploads/demo/body-special.pdf" }, isLocal: { active: true, count: 1, file: "/uploads/demo/body-local.pdf" } }
    : { isInternational: { active: true, count: 3, file: "/uploads/demo/body-intl.pdf" }, isSpecial: { active: true, count: 3, file: "/uploads/demo/body-special.pdf" }, isLocal: { active: true, count: 2, file: "/uploads/demo/body-local.pdf" } };

  const conference = mode === "FULL"
    ? {
        isInternationalConference: { active: true, count: 1, file: "/uploads/demo/conf-intl.pdf" },
        isLocalConference: { active: true, count: 1, file: "/uploads/demo/conf-local.pdf" },
        isOrganizing: { active: true, count: 1, file: "/uploads/demo/conf-org.pdf" },
        isInternationalArtsExhibition: { active: true, count: 1, file: "/uploads/demo/exh-intl.pdf" },
        isLocalArtsExhibition: { active: true, count: 1, file: "/uploads/demo/exh-local.pdf" },
      }
    : {
        isInternationalConference: { active: true, count: 5, file: "/uploads/demo/conf-intl.pdf" },
      };

  const thesisCount = mode === "FULL" ? 4 : 12;

  const publishedWorks = mode === "FULL"
    ? [
        { scope: "international", file: "/uploads/demo/work-intl-1.pdf", link: "https://example.org/works/1", publishingHousesName: "دار نشر تجريبية", publisherName: "ناشر تجريبي", publishYear: 2024 },
        { scope: "international", file: "/uploads/demo/work-intl-2.pdf", link: "https://example.org/works/2", publishingHousesName: "دار نشر تجريبية", publisherName: "ناشر تجريبي", publishYear: 2023 },
        { scope: "local", file: "/uploads/demo/work-local.pdf", link: "https://example.org/works/3", publishingHousesName: "دار نشر محلية", publisherName: "ناشر محلي", publishYear: 2022 },
      ]
    : [{ scope: "international" }, { scope: "international" }, { scope: "international" }, { scope: "international" }];

  const reviewActivities = mode === "FULL"
    ? { isInternational: { active: true, count: 1, file: "/uploads/demo/review-intl.pdf" }, isThesis: { active: true, count: 1, file: "/uploads/demo/review-thesis.pdf" }, isBook: { active: true, count: 1, file: "/uploads/demo/review-book.pdf" } }
    : { isInternational: { active: true, count: 3, file: "/uploads/demo/review-intl.pdf" } };

  const fundedResearch = mode === "FULL"
    ? { isMain: { active: true, count: 1, file: "/uploads/demo/funded-main.pdf" }, isParticipant: { active: true, count: 1, file: "/uploads/demo/funded-participant.pdf" } }
    : { isMain: { active: true, count: 2, file: "/uploads/demo/funded-main.pdf" } };

  const communityActivities = mode === "FULL" ? fullCommunity() : limitsCommunity();
  const administrativePositions = mode === "FULL"
    ? [{ title: ["عميد كلية"], file: "/uploads/demo/admin-dean.pdf" }, { title: ["رئيس قسم"], file: "/uploads/demo/admin-dept.pdf" }]
    : [{ title: ["رئيس جامعة"], file: "/uploads/demo/admin-president.pdf" }, { title: ["عميد كلية"], file: "/uploads/demo/admin-dean.pdf" }, { title: ["رئيس قسم"], file: "/uploads/demo/admin-dept.pdf" }];

  return {
    awardsGrantsPatents: awards,
    scientificBodyMembership: body,
    conferenceParticipation: conference,
    thesisSupervision: { isSupervised: { active: true, count: thesisCount, file: "/uploads/demo/thesis.pdf" } },
    publishedWorks,
    reviewActivities,
    fundedResearch,
    // academicActivities الحالية في الـschema فيها bookTranslations فقط.
    academicActivities: {
      bookTranslations: [{ title: "كتاب مترجم تجريبي", file: "/uploads/demo/translation.pdf" }],
    },
    communityActivities,
    administrativePositions,
  };
}

// درجات المحكّم التجريبية للأنشطة لكل شكل بيانات.
// الدرجة الفعلية النهائية تُحسب بـ normalizeEvaluation (buildEvaluation) وتُقارن هنا.
const JUDGE_ACTIVITY_SCORES = {
  FULL: { awardsGrantsPatents: 5, scientificBodyMembership: 2.5, conferenceParticipation: 3, thesisSupervision: 2, combinedGroupScore: 5, block6: 8 },
  LIMITS: { awardsGrantsPatents: 7, scientificBodyMembership: 7, conferenceParticipation: 7, thesisSupervision: 7, combinedGroupScore: 7, block6: 10 },
  EMPTY: { awardsGrantsPatents: 0, scientificBodyMembership: 0, conferenceParticipation: 0, thesisSupervision: 0, combinedGroupScore: 0, block6: 0 },
};

const ROLE_SCORES = { "وحيد": 2, "مراسل": 1, "مشارك": 0 };

const clampScore = (value, max) => Math.min(Math.max(Number(value) || 0, 0), max);

// يبني حمولة تقييم المحكّم من بيانات الطلب الفعلية (جداول الدرجات في الباك)،
// plus درجات الأنشطة الصريحة أعلاه — ثم يُمرّرها إلى buildEvaluation.
function judgePayload(app, mode) {
  const councilRows = (app.councilApprovedResearch || []).map((entry) => ({
    researchId: entry._id,
    researchScore: COUNCIL_TABLE[entry.councilRatingBand]?.[String(entry.isSpecialized)] ?? 0,
  }));
  const researchRows = (app.internationalResearchEvaluation || []).map((entry) => {
    const tableScore = INTERNATIONAL_TABLE[entry.quartile]?.[entry.researcherRole]?.[String(entry.isSpecialized)] ?? 0;
    return {
      researchId: entry._id,
      researchScore: Math.min(5, tableScore),
      researcherRoleScore: ROLE_SCORES[entry.researcherRole] ?? 0,
    };
  });

  const councilScore = clampScore(councilRows.reduce((sum, row) => sum + row.researchScore, 0), 20);
  const intlTableScore = (app.internationalResearchEvaluation || []).reduce(
    (sum, entry) => sum + (INTERNATIONAL_TABLE[entry.quartile]?.[entry.researcherRole]?.[String(entry.isSpecialized)] ?? 0),
    0,
  );
  const internationalScore = clampScore(intlTableScore, 35);

  const activity = { ...JUDGE_ACTIVITY_SCORES[mode] };
  const activityTotal = clampScore(Object.values(activity).reduce((sum, v) => sum + v, 0), 45);

  const expectedScores = {
    councilApprovedResearchScore: councilScore,
    internationalResearchScore: internationalScore,
    scientificActivity: activity,
    scientificActivityTotal: activityTotal,
    finalScore: clampScore(councilScore + internationalScore + activityTotal, 100),
  };

  return {
    payload: {
      councilApprovedResearchScore: councilScore,
      internationalResearchScore: internationalScore,
      scientificActivity: activity,
      councilApproved: councilRows,
      researchScores: researchRows,
    },
    expectedScores,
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

function judgeProgressFor(status, judgeId) {
  if (status === "draft") return [];
  const judgeStatus = { pending: "not_started", under_review: "started", evaluated: "finished" }[status] || "not_started";
  return [{ judgeId, slot: "primary", status: judgeStatus }];
}

function makeApplicationData(scenario, award, applicant, judge) {
  const mode = scenario.mode || scenario.key;
  const referenceCode = `DEMO-HUMAN-${scenario.key}-${Date.now()}`;
  const council = councilEntries(mode);
  const intl = intlEntries(mode);
  const scientificActivity = makeScientificActivity(mode);

  return {
    awardId: award._id,
    applicantId: applicant._id,
    status: scenario.status || "pending",
    judgmentIds: [judge._id],
    judgmentsBy: scenario.status === "evaluated" ? [judge._id] : [],
    judgeProgress: judgeProgressFor(scenario.status, judge._id),
    referenceCode,
    councilApprovedResearch: council,
    internationalResearchEvaluation: intl,
    scientificActivity,
  };
}

function printScenario(name, expectedValue, actualValue) {
  const rows = [
    ["درجة أبحاث المجلس", expectedValue.councilApprovedResearchScore, actualValue.councilApprovedResearchScore],
    ["درجة الأبحاث الدولية", expectedValue.internationalResearchScore, actualValue.internationalResearchScore],
    ["نشاط: الجوائز والمنح وبراءات الاختراع", expectedValue.scientificActivity.awardsGrantsPatents, actualValue.scientificActivity?.awardsGrantsPatents],
    ["نشاط: هيئات النشر والجمعيات", expectedValue.scientificActivity.scientificBodyMembership, actualValue.scientificActivity?.scientificBodyMembership],
    ["نشاط: المؤتمرات", expectedValue.scientificActivity.conferenceParticipation, actualValue.scientificActivity?.conferenceParticipation],
    ["نشاط: الإشراف على الرسائل", expectedValue.scientificActivity.thesisSupervision, actualValue.scientificActivity?.thesisSupervision],
    ["نشاط: البند المجمّع", expectedValue.scientificActivity.combinedGroupScore, actualValue.scientificActivity?.combinedGroupScore],
    ["نشاط: ب-6 المجتمعي والإداري", expectedValue.scientificActivity.block6, actualValue.scientificActivity?.block6],
    ["إجمالي الأنشطة", expectedValue.scientificActivityTotal, actualValue.scientificActivity?.total],
    ["الدرجة النهائية", expectedValue.finalScore, actualValue.finalScore],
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
  const admin = await getOrCreateUser("demo.human.admin@svu.edu.eg", "Demo Human Admin", "admin", "12345678901236");
  const supervisor = await getOrCreateUser("demo.human.supervisor@svu.edu.eg", "Demo Human Supervisor", "supervisor", "12345678901237");
  console.log(`Demo users: applicant=${applicant._id} judge=${judge._id} admin=${admin._id} supervisor=${supervisor._id}`);

  const results = [];
  const allMismatches = [];

  for (const scenario of SCENARIOS) {
    const appData = makeApplicationData(scenario, award, applicant, judge);
    const app = await Application.create(appData);

    const { payload, expectedScores } = judgePayload(app, scenario.mode);
    const evaluationData = buildEvaluation(payload, app.toObject());

    let evaluation = null;
    if (scenario.createEvaluation) {
      evaluation = await Evaluation.create({
        awardId: award._id,
        applicantId: applicant._id,
        judgeId: judge._id,
        application: app._id,
        evaluation: evaluationData,
        statusOfJudgment: scenario.status === "evaluated" ? "مقبول" : "قيد المراجعة",
      });
    }

    const mismatches = printScenario(scenario.key, expectedScores, evaluationData);
    allMismatches.push(...mismatches.map((m) => ({ scenario: scenario.key, ...m })));

    let pdfPath = null;
    let pdfSize = null;
    let pdfError = null;
    if (!evaluation) {
      pdfError = "no evaluation for this scenario";
    } else {
      try {
        const { createEvaluationPdfBuffer } = require("../utils/evaluationPdf");
        const pdfPromise = createEvaluationPdfBuffer({
          applicationId: app._id,
          user: judge,
          prizeKey: "Superiority",
        });
        const timeoutPromise = new Promise((_, reject) =>
          setTimeout(() => reject(new Error("PDF generation timed out after 60 seconds")), 60000),
        );
        const { buffer, filename } = await Promise.race([pdfPromise, timeoutPromise]);
        const outDir = path.join(process.cwd(), "generated-files", "superiority", "human");
        fs.mkdirSync(outDir, { recursive: true });
        const fullPath = path.join(outDir, filename);
        fs.writeFileSync(fullPath, buffer);
        pdfPath = fullPath;
        pdfSize = buffer.length;
      } catch (err) {
        pdfError = err && err.message ? err.message : String(err);
      }
    }

    results.push({
      scenario: scenario.key,
      status: app.status,
      applicationId: app._id,
      referenceCode: app.referenceCode,
      evaluationId: evaluation ? evaluation._id : null,
      pdfPath,
      pdfSize,
      pdfError,
    });
  }

  console.log("\n===== DEMO SUMMARY =====");
  for (const r of results) {
    console.log(`Scenario: ${r.scenario} (status: ${r.status})`);
    console.log(`  Application ID: ${r.applicationId}`);
    console.log(`  Reference code: ${r.referenceCode}`);
    console.log(`  Evaluation ID: ${r.evaluationId}`);
    if (r.pdfPath) {
      console.log(`  PDF: ${r.pdfPath} (${r.pdfSize} bytes)`);
    } else {
      console.log(`  PDF: not generated (${r.pdfError})`);
    }
  }
  console.log("\nDemo logins (password for all: DemoPass123!):");
  console.log("  Applicant:  demo.human.applicant@svu.edu.eg");
  console.log("  Judge:      demo.human.judge@svu.edu.eg");
  console.log("  Admin:      demo.human.admin@svu.edu.eg");
  console.log("  Supervisor: demo.human.supervisor@svu.edu.eg");
  console.log("\nPDF endpoints (with judge auth, evaluated/under-review only):");
  for (const r of results.filter((item) => item.evaluationId)) {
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

  // خروج صريح: تحميل وحدة PDF (Puppeteer) قد يترك مقابض مفتوحة تمنع إنهاء العملية طبيعيًا.
  process.exit(process.exitCode || 0);
}

main().catch((err) => {
  console.error("Error:", err && err.message ? err.message : err);
  if (err && err.stack) console.error(err.stack);
  process.exit(1);
});
