process.env.JWT_SECRET ||= "test-secret";
process.env.PDF_PREWARM = "0";

const assert = require("node:assert/strict");
const { test } = require("node:test");

const encouragingValidators = require("../../validators/encouraging/humanApplicationValidators");
const { validateResearchSection } = require("../../utils/encouraging/human/researchSubmitRules");
const EncouragingApplication = require("../../models/encouraging/human/application");
const { calculateGrades } = require("../../utils/encouraging/human/humanGrades");
const core = require("../../utils/encouraging/human/scoringCore");
const tables = require("../../utils/encouraging/human/scoringTables");
const { forms: encouragingRulesForms } = require("../../formRules/encouraging/human");
const { formatZodError } = require("../../middleware/validate");

const applicationId = "507f1f77bcf86cd799439011";
const authorId = "507f191e810c19729de860ea";

const councilEntry = () => ({
  researchAuthors: [authorId],
  journalTitle: "المجلة الجامعية",
  journalUrl: "https://example.com/journal",
  researchTitle: "عنوان البحث",
  researchUrl: "https://example.com/research",
  publishDate: "2025-01-15",
  journal_ISSN: "1234-5678",
  pageCountFrom: "1",
  pageCountTo: "10",
  DOIFactor: "10.1000/example",
  impactFactor: 2.5,
  isSpecialized: true,
  isScopusIndexed: false,
  councilRatingBand: "7",
});

const internationalEntry = (role = "وحيد") => ({
  ...councilEntry(),
  quartile: "q1",
  researcherRole: role,
});

const zodMessages = {
  journalTitle: "يُرجى إدخال عنوان المجلة.",
  journalUrl: "يُرجى إدخال رابط المجلة.",
  researchTitle: "يُرجى إدخال عنوان البحث.",
  researchUrl: "يُرجى إدخال رابط البحث.",
  publishDate: "يُرجى إدخال تاريخ النشر.",
  journal_ISSN: "يُرجى إدخال رقم المجلة.",
  pageCountFrom: "يُرجى إدخال رقم الصفحة الابتدائية.",
  pageCountTo: "يُرجى إدخال رقم الصفحة النهائية.",
  DOIFactor: "يُرجى إدخال DOI.",
  impactFactor: "يُرجى إدخال معامل التأثير.",
  isSpecialized: "يُرجى تحديد ما إذا كانت المجلة متخصصة.",
  isScopusIndexed: "يُرجى تحديد ما إذا كان البحث مفهرسًا في Scopus.",
  councilRatingBand: "يُرجى اختيار فئة المجلس الأعلى.",
  quartile: "يُرجى اختيار الربع.",
  researcherRole: "يُرجى اختيار دور الباحث.",
};

const issuesFor = (result, field) =>
  result.error.issues.filter((issue) => {
    const path = issue.path.join(".");
    return path === field || path.endsWith(`.${field}`);
  });

test("encouraging-human Mongoose subschema: required on writes, harmless on reads", async () => {
  const doc = new EncouragingApplication({
    awardId: applicationId, status: "pending",
    councilApprovedResearch: [councilEntry()],
    internationalResearchEvaluation: [internationalEntry()],
  });
  await doc.validate();
  assert.ok(doc, "complete entries pass Mongoose validation");
  assert.equal(doc.councilApprovedResearch[0].councilRatingBand, "7");
  assert.equal(doc.internationalResearchEvaluation[0].quartile, "q1");
  const intlPath = EncouragingApplication.schema.path("internationalResearchEvaluation").schema;
  for (const field of ["researcherRoles", "isFirstAuthor", "isCorrespondingAuthor"]) {
    assert.equal(intlPath.path(field), undefined, `${field} removed from subschema`);
  }

  const dirty = new EncouragingApplication({
    internationalResearchEvaluation: [
      { ...internationalEntry(), researcherRoles: ["باحث مراسل"], isFirstAuthor: true },
    ],
  });
  await dirty.validate();
  for (const field of ["researcherRoles", "isFirstAuthor", "isCorrespondingAuthor"]) {
    assert.equal(
      Object.hasOwn(dirty.internationalResearchEvaluation[0], field),
      false,
      `${field} not persisted on writes`,
    );
  }

  const missing = new EncouragingApplication({
    status: "pending",
    councilApprovedResearch: [(() => {
      const entry = councilEntry();
      delete entry.councilRatingBand;
      return entry;
    })()],
    internationalResearchEvaluation: [(() => {
      const entry = internationalEntry();
      delete entry.quartile;
      // الربع إلزامي بالموديل للأبحاث المفهرسة في Scopus فقط.
      entry.isScopusIndexed = true;
      return entry;
    })()],
  });
  const errors = missing.validateSync()?.errors || {};
  for (const path of [
    "councilApprovedResearch.0.councilRatingBand",
    "internationalResearchEvaluation.0.quartile",
  ]) {
    assert.ok(errors[path], `${path} should be required`);
    assert.match(errors[path].message, /يُرجى/);
  }

  const nonScopus = new EncouragingApplication({
    status: "pending",
    internationalResearchEvaluation: [(() => {
      const entry = internationalEntry();
      delete entry.quartile;
      entry.isScopusIndexed = false;
      return entry;
    })()],
  });
  assert.equal(
    Object.keys(nonScopus.validateSync()?.errors || {}).length,
    0,
    "non-Scopus entry without quartile saves (Scopus is not active)",
  );

  const oldDoc = new EncouragingApplication({
    status: "pending",
    councilApprovedResearch: [{ researchTitle: "بحث قديم" }],
  });
  assert.equal(oldDoc.councilApprovedResearch[0].researchTitle, "بحث قديم", "old stored data still loads/renders");
  assert.ok(oldDoc.validateSync().errors["councilApprovedResearch.0.journalTitle"]);
});

test("encouraging-human drafts are fully lenient; strictness is submit-only", () => {
  const draftResult = encouragingValidators.createHumanApplicationSchema.safeParse({
    awardId: applicationId, status: "draft",
    internationalResearchEvaluation: [{ researchTitle: "بحث تشجيعي" }],
    councilApprovedResearch: [{ researchTitle: "بحث تشجيعي" }],
  });
  assert.equal(draftResult.success, true, draftResult.success ? "" : JSON.stringify(formatZodError(draftResult.error)));

  const submitResult = encouragingValidators.createHumanApplicationSchema.safeParse({
    awardId: applicationId, status: "pending",
    internationalResearchEvaluation: [{ researchTitle: "بحث تشجيعي" }],
    councilApprovedResearch: [{ researchTitle: "بحث تشجيعي" }],
  });
  assert.equal(submitResult.success, false, "submit is strict");

  const strictSubmit = validateResearchSection({
    entries: [(() => {
      const entry = internationalEntry();
      delete entry.researcherRole;
      return entry;
    })()],
    arrayName: "internationalResearchEvaluation",
    mode: "submit",
    requireNonEmpty: false,
    strictResearchFields: true,
  });
  assert.ok(strictSubmit.errors.length > 0, "researcherRole required in strict submit");
});

test("encouraging-human scoring engine: section caps and B counts", () => {
  const app = {
    status: "pending",
    createdAt: new Date("2026-01-10"),
    councilApprovedResearch: [
      { _id: "c1", councilRatingBand: "7", isSpecialized: true, publishDate: "2025-05-01" },
    ],
    internationalResearchEvaluation: [
      { _id: "i1", quartile: "q1", researcherRole: "وحيد", isSpecialized: true, isScopusIndexed: true, publishDate: "2025-06-01" },
    ],
    scientificActivity: {},
  };
  const { evaluation, scoreDetails } = calculateGrades(app);
  assert.equal(evaluation.councilApprovedResearchScore, 12, "council 5 + intl 7");
  assert.equal(evaluation.internationalResearchEvaluationScore.researchTypeScore, 5, "council 2 + scopus 3");
  assert.equal(evaluation.internationalResearchEvaluationScore.researchRoleScore, 0.5);
  assert.equal(evaluation.internationalResearchEvaluationScore.total, 5.5);
  const typeDetail = scoreDetails.find((d) => d.key === "internationalResearchEvaluationScore.researchTypeScore");
  assert.deepEqual(typeDetail.counts, { scopus: 1, council_4_7: 1, council_1_3: 0 });
  assert.ok(core && tables);
});

test("encouraging-human form rules snapshot exists", () => {
  assert.ok(encouragingRulesForms.encouragingHuman, "encouragingHuman key");
  assert.equal(encouragingRulesForms.encouragingHuman.key, "encouragingHuman");
});

test("encouraging-human require-graph smoke test", () => {
  const modules = [
    "../../validators/encouraging/humanApplicationValidators",
    "../../validators/encouraging/human/applicationValidators",
    "../../validators/encouraging/human/evaluationValidators",
    "../../middleware/validate",
    "../../subschemas/encouraging/human/councilResearchEntry",
    "../../subschemas/encouraging/human/internationalResearchEntry",
    "../../models/encouraging/human/application",
    "../../models/encouraging/human/evaluation",
    "../../models/encouraging/human/grades",
    "../../utils/encouraging/human/researchSubmitRules",
    "../../utils/encouraging/human/scoringCore",
    "../../utils/encouraging/human/scoringConfig",
    "../../utils/encouraging/human/humanGrades",
    "../../utils/encouraging/human/generalSectorFiles",
    "../../utils/encouraging/human/applicationFileNaming",
    "../../utils/encouraging/human/applicationStatus",
    "../../errors/encouraging/human",
    "../../formRules/encouraging/human",
    "../../utils/encouraging/human/evaluationPdf",
    "../../utils/encouraging/human/files",
    "../../utils/encouraging/human/multer",
    "../../utils/encouraging/human/academicRefs",
    "../../utils/encouraging/human/awardStatus",
    "../../utils/encouraging/human/judgeProgress",
    "../../utils/encouraging/human/effectiveStatus",
    "../../utils/encouraging/human/fieldErrors",
    "../../utils/encouraging/human/communityActivities",
    "../../utils/encouraging/human/researchEnums",
    "../../utils/encouraging/human/pdfRender",
    "../../utils/encouraging/human/files",
    "../../utils/encouraging/human/multer",
    "../../utils/encouraging/human/academicRefs",
    "../../utils/encouraging/human/awardStatus",
    "../../utils/encouraging/human/judgeProgress",
    "../../utils/encouraging/human/effectiveStatus",
    "../../utils/encouraging/human/fieldErrors",
    "../../utils/encouraging/human/communityActivities",
    "../../utils/encouraging/human/researchEnums",
    "../../utils/encouraging/human/pdfRender",
    "../../utils/encouraging/human/files",
    "../../utils/encouraging/human/multer",
    "../../utils/encouraging/human/academicRefs",
    "../../utils/encouraging/human/awardStatus",
    "../../utils/encouraging/human/judgeProgress",
    "../../utils/encouraging/human/effectiveStatus",
    "../../utils/encouraging/human/fieldErrors",
    "../../utils/encouraging/human/communityActivities",
    "../../utils/encouraging/human/researchEnums",
    "../../utils/encouraging/human/pdfRender",
    "../../utils/encouraging/human/files",
    "../../utils/encouraging/human/multer",
    "../../utils/encouraging/human/academicRefs",
    "../../utils/encouraging/human/awardStatus",
    "../../utils/encouraging/human/judgeProgress",
    "../../utils/encouraging/human/effectiveStatus",
    "../../utils/encouraging/human/fieldErrors",
    "../../utils/encouraging/human/communityActivities",
    "../../utils/encouraging/human/researchEnums",
    "../../utils/encouraging/human/pdfRender",
    "../../controller/encouraging/human/applicationFactory",
    "../../controller/encouraging/human/evaluationFactory",
    "../../controller/encouraging/human/application",
    "../../controller/encouraging/human/evaluation",
  ];
  for (const modulePath of modules) assert.ok(require(modulePath), modulePath);
});
