process.env.JWT_SECRET ||= "test-secret";

const assert = require("node:assert/strict");
const { test } = require("node:test");

const appreciationValidators = require("../validators/appreciation/humanApplicationValidators");
const encouragingValidators = require("../validators/encouraging/humanApplicationValidators");
const { STRICT_RESEARCH_FIELDS, validateResearchSection } = require("../utils/researchSubmitRules");
const AppreciationApplication = require("../models/appreciation/human/application");
const EncouragingApplication = require("../models/encouraging/human/application");
const { calculateGrades } = require("../utils/appreciation/human/humanGrades");
const core = require("../utils/humanAwards/scoringCore");
const tables = require("../utils/humanAwards/scoringTables");
const { getFormRules } = require("../config/formRules");
const { formatZodError } = require("../middleware/validate");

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

const legacyEntry = () => {
  const entry = internationalEntry("وحيد");
  delete entry.researcherRole;
  return {
    ...entry,
    researcherRoles: ["باحث اول", "باحث مراسل"],
    isFirstAuthor: true,
    isCorrespondingAuthor: true,
  };
};

const zodMessages = {
  researchAuthors: "يُرجى إرسال قائمة المؤلفين.",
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

test("appreciation-human Zod: every research field is required per type", () => {
  const cases = [
    ["councilApprovedResearch", appreciationValidators.createHumanApplicationSchema, councilEntry],
    ["internationalResearchEvaluation", appreciationValidators.createHumanApplicationSchema, internationalEntry],
    ["councilApprovedResearch", appreciationValidators.updateHumanApplicationSchema, councilEntry],
    ["internationalResearchEvaluation", appreciationValidators.updateHumanApplicationSchema, internationalEntry],
  ];

  for (const [section, schema, makeEntry] of cases) {
    const full = makeEntry();
    const valid = schema.safeParse({
      ...(schema === appreciationValidators.createHumanApplicationSchema ? { awardId: applicationId } : {}),
      status: "pending",
      [section]: [full],
    });
    assert.equal(valid.success, true, `${section} full entry should pass: ${JSON.stringify(valid.error?.issues)}`);

    for (const [field] of STRICT_RESEARCH_FIELDS[section]) {
      // researchAuthors قائمة مسموح لها تكون فارغة/مفقودة؛ الدور يُفحص في اختبار منفصل.
      if (field === "researchAuthors") continue;
      // الربع إلزامي فقط للأبحاث المفهرسة في Scopus — يُفحص بعد الحلقة.
      if (field === "quartile") continue;
      const entry = makeEntry();
      delete entry[field];
      const result = schema.safeParse({
        ...(schema === appreciationValidators.createHumanApplicationSchema ? { awardId: applicationId } : {}),
      status: "pending",
        [section]: [entry],
      });
      assert.equal(result.success, false, `${section}.${field} must be required`);
      const issues = issuesFor(result, field);
      assert.ok(issues.length > 0, `${section}.${field} missing error path`);
      assert.equal(
        issues[0].message,
        zodMessages[field],
        `${section}.${field} message`,
      );
    }

    const blank = makeEntry();
    for (const key of ["journalTitle", "researchTitle", "researchUrl", "journal_ISSN", "DOIFactor"]) {
      blank[key] = "   ";
    }
    const blankResult = schema.safeParse({
      ...(schema === appreciationValidators.createHumanApplicationSchema ? { awardId: applicationId } : {}),
      status: "pending",
      [section]: [blank],
    });
    assert.equal(blankResult.success, false, `${section} blank strings must fail`);
  }

  // الربع: إلزامي فقط للبحث المفهرس في Scopus.
  const scopusEntry = internationalEntry();
  delete scopusEntry.quartile;
  scopusEntry.isScopusIndexed = true;
  const scopusMissing = appreciationValidators.createHumanApplicationSchema.safeParse({
    awardId: applicationId,
    status: "pending",
    internationalResearchEvaluation: [scopusEntry],
  });
  assert.equal(scopusMissing.success, false, "Scopus-indexed entry requires quartile");
  assert.ok(issuesFor(scopusMissing, "quartile").length > 0);

  const nonScopusEntry = internationalEntry();
  delete nonScopusEntry.quartile;
  nonScopusEntry.isScopusIndexed = false;
  const nonScopusMissing = appreciationValidators.createHumanApplicationSchema.safeParse({
    awardId: applicationId,
    status: "pending",
    internationalResearchEvaluation: [nonScopusEntry],
  });
  assert.equal(
    nonScopusMissing.success,
    true,
    `non-Scopus entry needs no quartile: ${JSON.stringify(nonScopusMissing.error?.issues)}`,
  );
});

test("appreciation-human Zod: wrong types and cross-type fields fail; council rating not forced internationally", () => {
  const council = appreciationValidators.createHumanApplicationSchema.safeParse({
    awardId: applicationId, status: "pending",
    councilApprovedResearch: [{ ...councilEntry(), councilRatingBand: "q1" }],
  });
  assert.equal(council.success, false);
  assert.match(council.error.issues[0].message, /فئة المجلس الأعلى/);

  const international = appreciationValidators.createHumanApplicationSchema.safeParse({
    awardId: applicationId, status: "pending",
    internationalResearchEvaluation: [{ ...internationalEntry(), quartile: "q9" }],
  });
  assert.equal(international.success, false);
  assert.ok(issuesFor(international, "quartile").length > 0);

  const twoRoles = appreciationValidators.createHumanApplicationSchema.safeParse({
    awardId: applicationId, status: "pending",
    internationalResearchEvaluation: [
      { ...internationalEntry(), researcherRole: ["وحيد", "مراسل"] },
    ],
  });
  assert.equal(twoRoles.success, false);
  assert.ok(issuesFor(twoRoles, "researcherRole").length > 0);

  const invalidRole = appreciationValidators.createHumanApplicationSchema.safeParse({
    awardId: applicationId, status: "pending",
    internationalResearchEvaluation: [
      { ...internationalEntry(), researcherRole: "غير معروف" },
    ],
  });
  assert.equal(invalidRole.success, false);
  assert.match(issuesFor(invalidRole, "researcherRole")[0].message, /دور الباحث/);

  const missingRole = appreciationValidators.createHumanApplicationSchema.safeParse({
    awardId: applicationId, status: "pending",
    internationalResearchEvaluation: [
      (() => { const entry = internationalEntry(); delete entry.researcherRole; return entry; })(),
    ],
  });
  assert.equal(missingRole.success, false);
  assert.equal(issuesFor(missingRole, "researcherRole")[0].message, zodMessages.researcherRole);

  const wrongSection = appreciationValidators.createHumanApplicationSchema.safeParse({
    awardId: applicationId, status: "pending",
    internationalResearchEvaluation: [councilEntry()],
  });
  assert.equal(wrongSection.success, false);
  // الربع الشرطي (Scopus فقط) يُفحص في اختبار «every research field» أعلاه،
  // وهنا يكفي أن البطاقة الناقصة تُرفض لدور الباحث المفقود.
  assert.ok(issuesFor(wrongSection, "researcherRole").length > 0);

  const noCouncilBand = internationalEntry();
  delete noCouncilBand.councilRatingBand;
  assert.equal(
    appreciationValidators.createHumanApplicationSchema.safeParse({
      awardId: applicationId, status: "pending",
      internationalResearchEvaluation: [noCouncilBand],
    }).success,
    true,
  );
});

test("appreciation-human single researcherRole: 3 valid roles, scoring reads only that field", () => {
  for (const [role, expected] of [["وحيد", 7], ["مراسل", 6], ["مشارك", 5]]) {
    const entry = internationalEntry(role);
    assert.equal(
      appreciationValidators.createHumanApplicationSchema.safeParse({
        awardId: applicationId, status: "pending",
        internationalResearchEvaluation: [entry],
      }).success,
      true,
      `${role} should pass`,
    );
    const score = calculateGrades({
      internationalResearchEvaluation: [
        { ...entry, publishDate: new Date().toISOString() },
      ],
    }).evaluation.councilApprovedResearchScore;
    assert.equal(score, expected, `${role} score`);
  }

  const oldClient = {
    ...internationalEntry(),
    researcherRoles: ["باحث مراسل"],
    isFirstAuthor: true,
    isCorrespondingAuthor: true,
  };
  const parsedOldClient = appreciationValidators.createHumanApplicationSchema.safeParse({
    awardId: applicationId, status: "pending",
    internationalResearchEvaluation: [oldClient],
  });
  assert.equal(parsedOldClient.success, true, "old keys are stripped, not rejected");
  const stripped = parsedOldClient.data.internationalResearchEvaluation[0];
  for (const key of ["researcherRoles", "isFirstAuthor", "isCorrespondingAuthor"]) {
    assert.equal(Object.hasOwn(stripped, key), false, `${key} stripped`);
  }

  //legacy: researcherRoles alone still scores exactly like the old scorer
  const legacy = legacyEntry();
  assert.equal(
    core.internationalEntryScore(legacy, tables),
    calculateGrades({
      internationalResearchEvaluation: [{ ...legacy, publishDate: new Date().toISOString() }],
    }).evaluation.councilApprovedResearchScore,
    "legacy entry score unchanged",
  );
  assert.equal(
    calculateGrades({
      internationalResearchEvaluation: [{ ...legacy, publishDate: new Date().toISOString() }],
    }).evaluation.councilApprovedResearchScore,
    tables.INTERNATIONAL_TABLE.q1["مراسل"].true,
    "legacy both-roles entry keeps the corresponding-author table score",
  );

  const hydrated = AppreciationApplication.hydrate({
    internationalResearchEvaluation: [{ ...legacy, _id: authorId }],
  });
  const stored = hydrated.internationalResearchEvaluation[0];
  assert.deepEqual(stored.researcherRoles, ["باحث اول", "باحث مراسل"], "legacy keys survive reads");
  assert.equal(stored.researcherRole, undefined, "no write-back during read");
  assert.equal(
    calculateGrades(hydrated).evaluation.councilApprovedResearchScore,
    tables.INTERNATIONAL_TABLE.q1["مراسل"].true,
    "hydrated legacy entry scores identically",
  );
});

test("appreciation-human submit completeness: every field required per type, branch-specific only", () => {
  for (const section of Object.keys(STRICT_RESEARCH_FIELDS)) {
    const makeEntry = section === "councilApprovedResearch" ? councilEntry : internationalEntry;
    const full = validateResearchSection({
      entries: [makeEntry()],
      arrayName: section,
      mode: "submit",
      requireNonEmpty: false,
      strictResearchFields: true,
    });
    assert.deepEqual(full.errors, [], `${section} full submit entry should pass`);

    for (const [field] of STRICT_RESEARCH_FIELDS[section]) {
      // researchAuthors قائمة مسموح لها تكون فارغة/مفقودة؛ الدور يُفحص في اختبار منفصل.
      if (field === "researchAuthors") continue;
      // الربع إلزامي فقط للأبحاث المفهرسة في Scopus — يُفحص بعد الحلقات.
      if (field === "quartile") continue;
      const entry = makeEntry();
      delete entry[field];
      const result = validateResearchSection({
        entries: [entry],
        arrayName: section,
        mode: "submit",
        requireNonEmpty: false,
        strictResearchFields: true,
      });
      const path = `${section}.0.${field}`;
      assert.equal(
        result.errorsByField[path],
        result.errors.find((error) => error.field === path)?.message,
        `${path} submit error`,
      );
      assert.match(result.errorsByField[path], /مطلوب$/, `${path} Arabic message`);
    }
  }

  const wrongBranch = validateResearchSection({
    entries: [{ ...councilEntry(), isScopusIndexed: true }],
    arrayName: "internationalResearchEvaluation",
    mode: "submit",
    requireNonEmpty: false,
    strictResearchFields: true,
  });
  assert.ok(wrongBranch.errorsByField["internationalResearchEvaluation.0.quartile"]);

  // الربع: إلزامي فقط للبحث المفهرس في Scopus في مسار البطاقة الصارم أيضًا.
  const scopusNoQuartile = internationalEntry();
  delete scopusNoQuartile.quartile;
  scopusNoQuartile.isScopusIndexed = true;
  const scopusResult = validateResearchSection({
    entries: [scopusNoQuartile],
    arrayName: "internationalResearchEvaluation",
    mode: "submit",
    requireNonEmpty: false,
    strictResearchFields: true,
  });
  assert.ok(scopusResult.errorsByField["internationalResearchEvaluation.0.quartile"]);

  const nonScopusNoQuartile = internationalEntry();
  delete nonScopusNoQuartile.quartile;
  nonScopusNoQuartile.isScopusIndexed = false;
  const nonScopusResult = validateResearchSection({
    entries: [nonScopusNoQuartile],
    arrayName: "internationalResearchEvaluation",
    mode: "submit",
    requireNonEmpty: false,
    strictResearchFields: true,
  });
  assert.deepEqual(nonScopusResult.errors, [], JSON.stringify(nonScopusResult.errors));
});

test("encouraging-human mirrors appreciation strict rules (exact copy)", () => {
  // التشجيعية الإنسانية نسخة مطابقة للتقديرية: نفس صرامة الحقول عند التقديم.
  const incomplete = encouragingValidators.createHumanApplicationSchema.safeParse({
    awardId: applicationId, status: "pending",
    councilApprovedResearch: [{ researchTitle: "بحث تشجيعي" }],
    internationalResearchEvaluation: [{ researchTitle: "بحث تشجيعي" }],
  });
  assert.equal(incomplete.success, false);
  for (const field of ["journalTitle", "researcherRole", "councilRatingBand"]) {
    assert.ok(
      issuesFor(incomplete, field).length > 0,
      `${field} required on submit`,
    );
  }

  // قواعد التقديم الصارمة نفسها (strictResearchFields: true).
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

  // الربع إلزامي للأبحاث المفهرسة في Scopus فقط، والمسودة حرة (نفس التقديرية).
  const complete = encouragingValidators.createHumanApplicationSchema.safeParse({
    awardId: applicationId, status: "pending",
    councilApprovedResearch: [councilEntry()],
    internationalResearchEvaluation: [internationalEntry()],
  });
  assert.equal(complete.success, true, complete.success ? "" : JSON.stringify(formatZodError(complete.error)));

  const encouragingDoc = new EncouragingApplication({
    awardId: applicationId, status: "pending",
    internationalResearchEvaluation: [internationalEntry()],
    councilApprovedResearch: [councilEntry()],
  });
  const encouragingErrors = encouragingDoc.validateSync()?.errors || {};
  assert.deepEqual(Object.keys(encouragingErrors), [], JSON.stringify(encouragingErrors));

  const intlPath = EncouragingApplication.schema.path("internationalResearchEvaluation")
    .schema;
  for (const field of ["researcherRoles", "isFirstAuthor", "isCorrespondingAuthor"]) {
    assert.equal(intlPath.path(field), undefined, `${field} removed from subschema`);
  }

  const oldDoc = new EncouragingApplication({
    status: "pending",
    councilApprovedResearch: [{ researchTitle: "بحث قديم" }],
  });
  assert.equal(oldDoc.councilApprovedResearch[0].researchTitle, "بحث قديم", "old stored data still loads/renders");
  assert.ok(oldDoc.validateSync().errors["councilApprovedResearch.0.journalTitle"]);
});

test("appreciation-human Mongoose subschema: required on writes, harmless on reads", async () => {
  const doc = new AppreciationApplication({
    awardId: applicationId, status: "pending",
    councilApprovedResearch: [councilEntry()],
    internationalResearchEvaluation: [internationalEntry()],
  });
  await doc.validate();
  assert.ok(doc, "complete entries pass Mongoose validation");
  assert.equal(doc.councilApprovedResearch[0].councilRatingBand, "7");
  assert.equal(doc.internationalResearchEvaluation[0].quartile, "q1");
  const intlPath = AppreciationApplication.schema.path("internationalResearchEvaluation")
    .schema;
  for (const field of ["researcherRoles", "isFirstAuthor", "isCorrespondingAuthor"]) {
    assert.equal(intlPath.path(field), undefined, `${field} removed from subschema`);
  }

  const dirty = new AppreciationApplication({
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

  const missing = new AppreciationApplication({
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

  const nonScopus = new AppreciationApplication({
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

  const oldDoc = new AppreciationApplication({
    status: "pending",
    councilApprovedResearch: [{ researchTitle: "بحث قديم" }],
  });
  assert.equal(oldDoc.councilApprovedResearch[0].researchTitle, "بحث قديم", "old stored data still loads/renders");
  assert.ok(oldDoc.validateSync().errors["councilApprovedResearch.0.journalTitle"]);
});

test("appreciation-human drafts are fully lenient; strictness is submit-only", async () => {
  const emptyDraft = appreciationValidators.createHumanApplicationSchema.safeParse({
    awardId: applicationId,
  });
  assert.equal(emptyDraft.success, true, "empty draft passes");
  assert.deepEqual(emptyDraft.data.councilApprovedResearch, []);
  assert.deepEqual(emptyDraft.data.internationalResearchEvaluation, []);

  const halfFilled = appreciationValidators.createHumanApplicationSchema.safeParse({
    awardId: applicationId,
    status: "draft",
    councilApprovedResearch: [{ researchTitle: "نصف بحث", journalTitle: "   " }],
    internationalResearchEvaluation: [{ researchTitle: "بحث آخر", quartile: "" }],
    scientificActivity: { publishedWorks: [{ title: [] }] },
  });
  assert.equal(halfFilled.success, true, "partial entries and empty strings pass on drafts");

  const wrongType = appreciationValidators.createHumanApplicationSchema.safeParse({
    awardId: applicationId,
    status: "draft",
    internationalResearchEvaluation: [{ isScopusIndexed: "نعم" }],
  });
  assert.equal(wrongType.success, false, "wrong type still fails on a draft");
  assert.ok(issuesFor(wrongType, "isScopusIndexed").length > 0);

  const wrongRole = appreciationValidators.createHumanApplicationSchema.safeParse({
    awardId: applicationId,
    status: "draft",
    internationalResearchEvaluation: [{ researcherRole: "دور غير معروف" }],
  });
  assert.equal(wrongRole.success, false, "invalid enum still fails on a draft");
  assert.ok(issuesFor(wrongRole, "researcherRole").length > 0);

  const editingPending = appreciationValidators.updateHumanApplicationSchema.safeParse({
    internationalResearchEvaluation: [{ researchTitle: "نصف بحث" }],
    __existingStatus: "pending",
  });
  assert.equal(editingPending.success, false, "editing a pending application stays strict");
  assert.ok(editingPending.error.issues.length > 10);
  for (const issue of editingPending.error.issues) {
    assert.match(issue.path.join("."), /^internationalResearchEvaluation\.0\./);
    assert.match(issue.message, /[\u0600-\u06FF]/);
  }

  const submitMissing = appreciationValidators.createHumanApplicationSchema.safeParse({
    awardId: applicationId,
    status: "pending",
    internationalResearchEvaluation: [{ researchTitle: "بحث ناقص" }],
  });
  assert.equal(submitMissing.success, false);
  assert.equal(
    submitMissing.error.issues.filter((i) => i.path[0] === "internationalResearchEvaluation").length,
    12,
    "all strict fields except researchTitle, the optional authors list, and the Scopus-conditional quartile are reported with the entry index",
  );

  const draftDoc = new AppreciationApplication({
    awardId: applicationId,
    status: "draft",
    councilApprovedResearch: [{ researchTitle: "نصف بحث" }],
    internationalResearchEvaluation: [{ researchTitle: "نصف بحث" }],
  });
  await draftDoc.validate();
  assert.equal(Object.keys(draftDoc.validateSync()?.errors || {}).length, 0, "empty draft saves");
  calculateGrades(draftDoc);
  assert.ok(draftDoc.councilApprovedResearch[0].researchTitle, "draft entry kept on save");
});

test("appreciation-human accepts frontend researchAuthors shapes and normalizes optional values", async () => {
  const draftSchema = appreciationValidators.buildCreateHumanApplicationSchema("applicant");
  const submitSchema = appreciationValidators.createHumanApplicationSchema;

  for (const shape of [undefined, null, [], [authorId]]) {
    const entry = councilEntry();
    if (shape === undefined) delete entry.researchAuthors;
    else entry.researchAuthors = shape;
    const result = draftSchema.safeParse({
      awardId: applicationId,
      status: "draft",
      councilApprovedResearch: [entry],
    });
    assert.equal(result.success, true, `draft accepts researchAuthors=${JSON.stringify(shape)}`);
  }

  // الشكل الكامل الذي كان يُنتج خطأين: قاعدة فارغة/قيم فارغة وأرقام كنصوص.
  const messyEntry = {
    ...councilEntry(),
    researchAuthors: null,
    journal_ISSN: "   ",
    impactFactor: "",
    DOIFactor: null,
    isSpecialized: null,
    isScopusIndexed: null,
    publishDate: null,
  };
  const messyDraft = draftSchema.safeParse({
    awardId: applicationId,
    status: "draft",
    councilApprovedResearch: [messyEntry],
  });
  assert.equal(messyDraft.success, true, JSON.stringify(messyDraft.error?.issues));

  const wrongType = draftSchema.safeParse({
    awardId: applicationId,
    status: "draft",
    councilApprovedResearch: [{ ...councilEntry(), isScopusIndexed: "ربما" }],
  });
  assert.equal(wrongType.success, false, "a present non-null wrong type still fails on draft");

  for (const role of ["وحيد", "مراسل", "مشارك"]) {
    const entry = internationalEntry(role);
    entry.researchAuthors = [];
    assert.equal(
      draftSchema.safeParse({
        awardId: applicationId,
        status: "draft",
        internationalResearchEvaluation: [entry],
      }).success,
      true,
      `${role}: empty authors accepted on draft`,
    );
    const submitted = submitSchema.safeParse({
      awardId: applicationId,
      status: "pending",
      internationalResearchEvaluation: [entry],
    });
    if (role === "وحيد") {
      assert.equal(submitted.success, true, "single author may submit with an empty list");
    } else {
      assert.equal(submitted.success, false, `${role} needs an author on submit`);
      assert.ok(issuesFor(submitted, "researchAuthors").length > 0);
    }
  }

  for (const shape of [undefined, null, []]) {
    const entry = internationalEntry("وحيد");
    if (shape === undefined) delete entry.researchAuthors;
    else entry.researchAuthors = shape;
    assert.equal(
      submitSchema.safeParse({
        awardId: applicationId,
        status: "pending",
        internationalResearchEvaluation: [entry],
      }).success,
      true,
      `single author submit accepts researchAuthors=${JSON.stringify(shape)}`,
    );
  }

  const sectionEmpty = validateResearchSection({
    entries: [internationalEntry("وحيد")].map((entry) => ({ ...entry, researchAuthors: [] })),
    arrayName: "internationalResearchEvaluation",
    mode: "submit",
    requireNonEmpty: false,
    strictResearchFields: true,
  });
  assert.deepEqual(sectionEmpty.errors, [], "strict submit treats authors as a list, not non-empty");
  const sectionCorresponding = validateResearchSection({
    entries: [internationalEntry("مراسل")].map((entry) => ({ ...entry, researchAuthors: [] })),
    arrayName: "internationalResearchEvaluation",
    mode: "submit",
    requireNonEmpty: false,
    strictResearchFields: true,
  });
  assert.ok(sectionCorresponding.errorsByField["internationalResearchEvaluation.0.researchAuthors"]);

  const draftDoc = new AppreciationApplication({
    awardId: applicationId,
    status: "draft",
    councilApprovedResearch: [{ ...councilEntry(), researchAuthors: null }],
  });
  await draftDoc.validate();
  assert.equal(Object.keys(draftDoc.validateSync()?.errors || {}).length, 0);
});

test("appreciation-human status values and transitions follow the authenticated role", () => {
  const {
    HUMAN_APPLICANT_STATUS_VALUES,
    HUMAN_JUDGE_STATUS_VALUES,
    HUMAN_ADMIN_STATUS_VALUES,
  } = require("../utils/applicationStatus");

  const createAs = (role, payload) =>
    appreciationValidators.buildCreateHumanApplicationSchema(role).safeParse({
      awardId: applicationId,
      ...payload,
    });
  const updateAs = (role, payload) =>
    appreciationValidators.buildUpdateHumanApplicationSchema(role).safeParse(payload);

  for (const status of HUMAN_APPLICANT_STATUS_VALUES) {
    assert.equal(createAs("applicant", { status }).success, true, `applicant may ${status}`);
  }
  const escalation = createAs("applicant", { status: "under_review", role: "admin" });
  assert.equal(escalation.success, false, "body cannot grant a privileged role");
  assert.match(issuesFor(escalation, "status")[0].message, /مسودة، معلّق/);

  for (const status of HUMAN_JUDGE_STATUS_VALUES) {
    assert.equal(
      updateAs("judge", { status, __existingStatus: "pending" }).success,
      true,
      `judge may set ${status}`,
    );
  }
  assert.equal(updateAs("judge", { status: "under_review", __existingStatus: "pending" }).success, true);
  assert.equal(updateAs("judge", { status: "pending", __existingStatus: "under_review" }).success, true);
  assert.equal(updateAs("judge", { status: "evaluated", __existingStatus: "pending" }).success, false);

  for (const status of HUMAN_ADMIN_STATUS_VALUES) {
    assert.equal(
      updateAs("admin", { status, __existingStatus: status }).success,
      true,
      `admin may set ${status}`,
    );
  }

  const invalid = updateAs("judge", { status: "غير_موجود", __existingStatus: "pending" });
  assert.equal(invalid.success, false);
  const invalidIssue = issuesFor(invalid, "status")[0];
  assert.match(invalidIssue.message, /معلّق، قيد المراجعة/);
  assert.match(invalidIssue.hint, /معلّق، قيد المراجعة/);

  for (const role of ["judge", "admin", "supervisor"]) {
    assert.equal(
      updateAs(role, {
        scientificActivity: { publishedWorks: [{ title: "" }] },
        __existingStatus: "pending",
      }).success,
      true,
      `${role} update without status stays lenient`,
    );
  }

  const badTransitions = [
    updateAs("applicant", { status: "draft", __existingStatus: "pending" }),
    updateAs("judge", { status: "pending", __existingStatus: "evaluated" }),
    updateAs("admin", { status: "draft", __existingStatus: "pending" }),
  ];
  for (const result of badTransitions) {
    assert.equal(result.success, false, "invalid transition is rejected");
    assert.match(issuesFor(result, "status")[0].message, /لا يمكن تغيير حالة الطلب/);
  }
});

test("appreciation-human translated-book files: defined in form rules, free on draft, required on submit", async () => {
  const translationField =
    getFormRules().forms.appreciationHuman.fields.scientificActivity.fields.academicActivities
      .fields.bookTranslations;
  assert.ok(translationField, "bookTranslations must exist in appreciationHuman form rules");
  assert.equal(translationField.type, "array");
  assert.equal(translationField.maxItems, 100);
  assert.deepEqual(Object.keys(translationField.fields), ["title", "pdf", "image"]);
  assert.equal(translationField.fields.title.hint, "يُرجى إدخال عنوان الكتاب المترجم.");

  const entry = (extra = {}) => ({ title: "كتاب مترجم", ...extra });
  const payload = (status, bookTranslation) => ({
    awardId: applicationId,
    status,
    scientificActivity: { academicActivities: { bookTranslations: [bookTranslation] } },
  });

  // المسودة حرة: العنوان لوحده يكفي، والملف مش إلزامي.
  const draft = appreciationValidators.createHumanApplicationSchema.safeParse(
    payload("draft", entry()),
  );
  assert.equal(draft.success, true, JSON.stringify(draft.error?.issues));
  assert.equal(
    draft.data.scientificActivity.academicActivities.bookTranslations[0].title,
    "كتاب مترجم",
  );

  // التقديم: أي مستند (pdf أو صورة) مقبول.
  for (const proof of [{ pdf: "/uploads/translation.pdf" }, { image: "/uploads/translation.png" }]) {
    const submitted = appreciationValidators.createHumanApplicationSchema.safeParse(
      payload("pending", entry(proof)),
    );
    assert.equal(submitted.success, true, `${Object.keys(proof)[0]}: ${JSON.stringify(submitted.error?.issues)}`);
  }

  const missingFile = appreciationValidators.createHumanApplicationSchema.safeParse(
    payload("pending", entry()),
  );
  assert.equal(missingFile.success, false);
  const fileError = formatZodError(missingFile.error).errors.find((error) =>
    error.field.endsWith("bookTranslations.0.pdf"),
  );
  assert.ok(fileError, "missing proof must be reported on the translation entry index");
  assert.match(fileError.message, /إرفاق مستند إثبات الترجمة/);
  assert.match(fileError.hint, /PDF|JPG/);

  // الطلب الحقيقي multipart: الإثبات ملف باسم <مسار العنصر>[proof] — القاعدة تعتبره موثّقًا
  const uploadedProofItemPaths = require("../utils/generalSectorFiles").uploadedProofItemPaths;
  const proofPaths = uploadedProofItemPaths([
    { fieldname: "scientificActivity[academicActivities][bookTranslations][1][proof]" },
  ]);
  assert.ok(proofPaths.has("scientificActivity.academicActivities.bookTranslations.1"));
  const multipartSubmit = appreciationValidators
    .buildCreateHumanApplicationSchema("applicant", proofPaths)
    .safeParse({
      awardId: applicationId,
      status: "pending",
      scientificActivity: {
        academicActivities: {
          bookTranslations: [{ title: "كتاب من رابط محفوظ", pdf: "/uploads/old.pdf" }, entry()],
        },
      },
    });
  assert.equal(multipartSubmit.success, true, JSON.stringify(multipartSubmit.error?.issues));

  // التعديل (PUT): نفس التعامل مع اسم [proof] وقت تحويل المسودة لتقديم
  const multipartUpdate = appreciationValidators
    .buildUpdateHumanApplicationSchema("applicant", proofPaths)
    .safeParse({
      status: "pending",
      __existingStatus: "draft",
      scientificActivity: {
        academicActivities: {
          bookTranslations: [{ title: "كتاب من رابط محفوظ", pdf: "/uploads/old.pdf" }, entry()],
        },
      },
    });
  assert.equal(multipartUpdate.success, true, JSON.stringify(multipartUpdate.error?.issues));

  // وبدون ملف مرفوع يظل الرفض قائمًا في التعديل أيضًا
  const multipartUpdateNoProof = appreciationValidators
    .buildUpdateHumanApplicationSchema("applicant", new Set())
    .safeParse({
      status: "pending",
      __existingStatus: "draft",
      scientificActivity: {
        academicActivities: {
          bookTranslations: [entry()],
        },
      },
    });
  assert.equal(multipartUpdateNoProof.success, false);
  assert.ok(
    formatZodError(multipartUpdateNoProof.error).errors.some((error) =>
      error.field.endsWith("bookTranslations.0.pdf"),
    ),
  );

  const missingTitle = appreciationValidators.createHumanApplicationSchema.safeParse(
    payload("pending", { pdf: "/uploads/translation.pdf" }),
  );
  assert.equal(missingTitle.success, false);
  const titleError = formatZodError(missingTitle.error).errors.find((error) =>
    error.field.endsWith("bookTranslations.0.title"),
  );
  assert.ok(titleError);
  assert.match(titleError.message, /عنوان الكتاب المترجم/);
  assert.match(titleError.hint, /عنوان الكتاب المترجم/);
  assert.doesNotMatch(titleError.hint, /نوع النشاط/);

  // الموديل يحفظ مساري الملف مع بعض (نفس شكل اللي بيبنيه الـ multipart).
  const doc = new AppreciationApplication({
    awardId: applicationId,
    status: "pending",
    scientificActivity: {
      academicActivities: {
        bookTranslations: [entry({ pdf: "/uploads/translation.pdf", image: "/uploads/translation.png" })],
      },
    },
  });
  await doc.validate();
  const stored = doc.scientificActivity.academicActivities.bookTranslations[0];
  assert.equal(stored.pdf, "/uploads/translation.pdf");
  assert.equal(stored.image, "/uploads/translation.png");
});

test("require-graph smoke test", () => {
  const modules = [
    "../validators/humanAwards/applicationValidators",
    "../validators/appreciation/humanApplicationValidators",
    "../validators/encouraging/humanApplicationValidators",
    "../middleware/validate",
    "../subschemas/appreciationHumanCouncilResearchEntry",
    "../subschemas/appreciationHumanInternationalResearchEntry",
    "../models/appreciation/human/application",
    "../models/encouraging/human/application",
    "../utils/researchSubmitRules",
    "../utils/humanAwards/scoringCore",
    "../utils/appreciation/human/scoringConfig",
    "../utils/appreciation/human/humanGrades",
    "../controller/humanAwards/applicationFactory",
    "../controller/appreciation/human/application",
    "../controller/encouraging/human/application",
    "../config/formRules",
    "../controller/appreciation/general/application",
  ];
  for (const modulePath of modules) assert.ok(require(modulePath), modulePath);
});
