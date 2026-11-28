process.env.JWT_SECRET ||= "test-secret";
process.env.PDF_PREWARM = "0";

const assert = require("node:assert/strict");
const { test } = require("node:test");

const superiorityValidators = require("../../../validators/superiority/humanApplicationValidators");
const { STRICT_RESEARCH_FIELDS, validateResearchSection } = require("../../../utils/superiority/human/researchSubmitRules");
const SuperiorityApplication = require("../../../models/superiority/human/application");
const { forms: superiorityForms } = require("../../../formRules/superiority/human");
const { formatZodError } = require("../../../middleware/validate");

const applicationId = "507f1f77bcf86cd799439011";
const legacyEntryId = "507f191e810c19729de860ea";

const councilEntry = () => ({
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

test("superiority-human Zod: every research field is required per type", () => {
  const cases = [
    ["councilApprovedResearch", superiorityValidators.createHumanApplicationSchema, councilEntry],
    ["internationalResearchEvaluation", superiorityValidators.createHumanApplicationSchema, internationalEntry],
    ["councilApprovedResearch", superiorityValidators.updateHumanApplicationSchema, councilEntry],
    ["internationalResearchEvaluation", superiorityValidators.updateHumanApplicationSchema, internationalEntry],
  ];

  for (const [section, schema, makeEntry] of cases) {
    const full = makeEntry();
    const valid = schema.safeParse({
      ...(schema === superiorityValidators.createHumanApplicationSchema ? { awardId: applicationId } : {}),
      status: "pending",
      [section]: [full],
    });
    assert.equal(valid.success, true, `${section} full entry should pass: ${JSON.stringify(valid.error?.issues)}`);

    for (const [field] of STRICT_RESEARCH_FIELDS[section]) {
      // الربع إلزامي فقط للأبحاث المفهرسة في Scopus — يُفحص بعد الحلقة.
      if (field === "quartile") continue;
      const entry = makeEntry();
      delete entry[field];
      const result = schema.safeParse({
        ...(schema === superiorityValidators.createHumanApplicationSchema ? { awardId: applicationId } : {}),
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
      ...(schema === superiorityValidators.createHumanApplicationSchema ? { awardId: applicationId } : {}),
      status: "pending",
      [section]: [blank],
    });
    assert.equal(blankResult.success, false, `${section} blank strings must fail`);
  }

  // الربع: إلزامي فقط للبحث المفهرس في Scopus.
  const scopusEntry = internationalEntry();
  delete scopusEntry.quartile;
  scopusEntry.isScopusIndexed = true;
  const scopusMissing = superiorityValidators.createHumanApplicationSchema.safeParse({
    awardId: applicationId,
    status: "pending",
    internationalResearchEvaluation: [scopusEntry],
  });
  assert.equal(scopusMissing.success, false, "Scopus-indexed entry requires quartile");
  assert.ok(issuesFor(scopusMissing, "quartile").length > 0);

  const nonScopusEntry = internationalEntry();
  delete nonScopusEntry.quartile;
  nonScopusEntry.isScopusIndexed = false;
  const nonScopusMissing = superiorityValidators.createHumanApplicationSchema.safeParse({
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

test("superiority-human Zod: wrong types and cross-type fields fail; council rating not forced internationally", () => {
  const council = superiorityValidators.createHumanApplicationSchema.safeParse({
    awardId: applicationId, status: "pending",
    councilApprovedResearch: [{ ...councilEntry(), councilRatingBand: "q1" }],
  });
  assert.equal(council.success, false);
  assert.match(council.error.issues[0].message, /فئة المجلس الأعلى/);

  const international = superiorityValidators.createHumanApplicationSchema.safeParse({
    awardId: applicationId, status: "pending",
    internationalResearchEvaluation: [{ ...internationalEntry(), quartile: "q9" }],
  });
  assert.equal(international.success, false);
  assert.ok(issuesFor(international, "quartile").length > 0);

  const twoRoles = superiorityValidators.createHumanApplicationSchema.safeParse({
    awardId: applicationId, status: "pending",
    internationalResearchEvaluation: [
      { ...internationalEntry(), researcherRole: ["وحيد", "مراسل"] },
    ],
  });
  assert.equal(twoRoles.success, false);
  assert.ok(issuesFor(twoRoles, "researcherRole").length > 0);

  const invalidRole = superiorityValidators.createHumanApplicationSchema.safeParse({
    awardId: applicationId, status: "pending",
    internationalResearchEvaluation: [
      { ...internationalEntry(), researcherRole: "غير معروف" },
    ],
  });
  assert.equal(invalidRole.success, false);
  assert.match(issuesFor(invalidRole, "researcherRole")[0].message, /دور الباحث/);

  const missingRole = superiorityValidators.createHumanApplicationSchema.safeParse({
    awardId: applicationId, status: "pending",
    internationalResearchEvaluation: [
      (() => { const entry = internationalEntry(); delete entry.researcherRole; return entry; })(),
    ],
  });
  assert.equal(missingRole.success, false);
  assert.equal(issuesFor(missingRole, "researcherRole")[0].message, zodMessages.researcherRole);

  const wrongSection = superiorityValidators.createHumanApplicationSchema.safeParse({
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
    superiorityValidators.createHumanApplicationSchema.safeParse({
      awardId: applicationId, status: "pending",
      internationalResearchEvaluation: [noCouncilBand],
    }).success,
    true,
  );
});

test("superiority-human single researcherRole: 3 valid roles, scoring reads only that field", () => {
  for (const role of ["وحيد", "مراسل", "مشارك"]) {
    const entry = internationalEntry(role);
    assert.equal(
      superiorityValidators.createHumanApplicationSchema.safeParse({
        awardId: applicationId, status: "pending",
        internationalResearchEvaluation: [entry],
      }).success,
      true,
      `${role} should pass`,
    );
  }

  const oldClient = {
    ...internationalEntry(),
    researcherRoles: ["باحث مراسل"],
    isFirstAuthor: true,
    isCorrespondingAuthor: true,
  };
  const parsedOldClient = superiorityValidators.createHumanApplicationSchema.safeParse({
    awardId: applicationId, status: "pending",
    internationalResearchEvaluation: [oldClient],
  });
  assert.equal(parsedOldClient.success, true, "old keys are stripped, not rejected");
  const stripped = parsedOldClient.data.internationalResearchEvaluation[0];
  for (const key of ["researcherRoles", "isFirstAuthor", "isCorrespondingAuthor"]) {
    assert.equal(Object.hasOwn(stripped, key), false, `${key} stripped`);
  }

  //legacy: researcherRoles alone still read like the old keys
  const legacy = legacyEntry();

  const hydrated = SuperiorityApplication.hydrate({
    internationalResearchEvaluation: [{ ...legacy, _id: legacyEntryId }],
  });
  const stored = hydrated.internationalResearchEvaluation[0];
  assert.deepEqual(stored.researcherRoles, ["باحث اول", "باحث مراسل"], "legacy keys survive reads");
  assert.equal(stored.researcherRole, undefined, "no write-back during read");
});

test("superiority-human submit completeness: every field required per type, branch-specific only", () => {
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

test("superiority-human Mongoose subschema: required on writes, harmless on reads", async () => {
  const doc = new SuperiorityApplication({
    awardId: applicationId, status: "pending",
    councilApprovedResearch: [councilEntry()],
    internationalResearchEvaluation: [internationalEntry()],
  });
  await doc.validate();
  assert.ok(doc, "complete entries pass Mongoose validation");
  assert.equal(doc.councilApprovedResearch[0].councilRatingBand, "7");
  assert.equal(doc.internationalResearchEvaluation[0].quartile, "q1");
  const intlPath = SuperiorityApplication.schema.path("internationalResearchEvaluation")
    .schema;
  for (const field of ["researcherRoles", "isFirstAuthor", "isCorrespondingAuthor"]) {
    assert.equal(intlPath.path(field), undefined, `${field} removed from subschema`);
  }

  const dirty = new SuperiorityApplication({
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

  const missing = new SuperiorityApplication({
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

  const nonScopus = new SuperiorityApplication({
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

  const oldDoc = new SuperiorityApplication({
    status: "pending",
    councilApprovedResearch: [{ researchTitle: "بحث قديم" }],
  });
  assert.equal(oldDoc.councilApprovedResearch[0].researchTitle, "بحث قديم", "old stored data still loads/renders");
  assert.ok(oldDoc.validateSync().errors["councilApprovedResearch.0.journalTitle"]);
});

test("superiority-human drafts are fully lenient; strictness is submit-only", async () => {
  const emptyDraft = superiorityValidators.createHumanApplicationSchema.safeParse({
    awardId: applicationId,
  });
  assert.equal(emptyDraft.success, true, "empty draft passes");
  assert.deepEqual(emptyDraft.data.councilApprovedResearch, []);
  assert.deepEqual(emptyDraft.data.internationalResearchEvaluation, []);

  const halfFilled = superiorityValidators.createHumanApplicationSchema.safeParse({
    awardId: applicationId,
    status: "draft",
    councilApprovedResearch: [{ researchTitle: "نصف بحث", journalTitle: "   " }],
    internationalResearchEvaluation: [{ researchTitle: "بحث آخر", quartile: "" }],
    scientificActivity: { publishedWorks: [{ title: [] }] },
  });
  assert.equal(halfFilled.success, true, "partial entries and empty strings pass on drafts");

  const wrongType = superiorityValidators.createHumanApplicationSchema.safeParse({
    awardId: applicationId,
    status: "draft",
    internationalResearchEvaluation: [{ isScopusIndexed: "نعم" }],
  });
  assert.equal(wrongType.success, false, "wrong type still fails on a draft");
  assert.ok(issuesFor(wrongType, "isScopusIndexed").length > 0);

  const wrongRole = superiorityValidators.createHumanApplicationSchema.safeParse({
    awardId: applicationId,
    status: "draft",
    internationalResearchEvaluation: [{ researcherRole: "دور غير معروف" }],
  });
  assert.equal(wrongRole.success, false, "invalid enum still fails on a draft");
  assert.ok(issuesFor(wrongRole, "researcherRole").length > 0);

  const editingPending = superiorityValidators.updateHumanApplicationSchema.safeParse({
    internationalResearchEvaluation: [{ researchTitle: "نصف بحث" }],
    __existingStatus: "pending",
  });
  assert.equal(editingPending.success, false, "editing a pending application stays strict");
  assert.ok(editingPending.error.issues.length > 10);
  for (const issue of editingPending.error.issues) {
    assert.match(issue.path.join("."), /^internationalResearchEvaluation\.0\./);
    assert.match(issue.message, /[\u0600-\u06FF]/);
  }

  const submitMissing = superiorityValidators.createHumanApplicationSchema.safeParse({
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

  const draftDoc = new SuperiorityApplication({
    awardId: applicationId,
    status: "draft",
    councilApprovedResearch: [{ researchTitle: "نصف بحث" }],
    internationalResearchEvaluation: [{ researchTitle: "نصف بحث" }],
  });
  await draftDoc.validate();
  assert.equal(Object.keys(draftDoc.validateSync()?.errors || {}).length, 0, "empty draft saves");
  assert.ok(draftDoc.councilApprovedResearch[0].researchTitle, "draft entry kept on save");
});

test("superiority-human status values and transitions follow the authenticated role", () => {
  const {
    HUMAN_APPLICANT_STATUS_VALUES,
    HUMAN_JUDGE_STATUS_VALUES,
    HUMAN_ADMIN_STATUS_VALUES,
  } = require("../../../utils/superiority/human/applicationStatus");

  const createAs = (role, payload) =>
    superiorityValidators.buildCreateHumanApplicationSchema(role).safeParse({
      awardId: applicationId,
      ...payload,
    });
  const updateAs = (role, payload) =>
    superiorityValidators.buildUpdateHumanApplicationSchema(role).safeParse(payload);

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

test("superiority-human translated-book files: defined in form rules, free on draft, required on submit", async () => {
  const translationField =
    superiorityForms.superiorityHuman.fields.scientificActivity.fields.academicActivities
      .fields.bookTranslations;
  assert.ok(translationField, "bookTranslations must exist in superiorityHuman form rules");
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
  const draft = superiorityValidators.createHumanApplicationSchema.safeParse(
    payload("draft", entry()),
  );
  assert.equal(draft.success, true, JSON.stringify(draft.error?.issues));
  assert.equal(
    draft.data.scientificActivity.academicActivities.bookTranslations[0].title,
    "كتاب مترجم",
  );

  // التقديم: أي مستند (pdf أو صورة) مقبول.
  for (const proof of [{ pdf: "/uploads/translation.pdf" }, { image: "/uploads/translation.png" }]) {
    const submitted = superiorityValidators.createHumanApplicationSchema.safeParse(
      payload("pending", entry(proof)),
    );
    assert.equal(submitted.success, true, `${Object.keys(proof)[0]}: ${JSON.stringify(submitted.error?.issues)}`);
  }

  const missingFile = superiorityValidators.createHumanApplicationSchema.safeParse(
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
  const uploadedProofItemPaths = require("../../../utils/superiority/human/generalSectorFiles").uploadedProofItemPaths;
  const proofPaths = uploadedProofItemPaths([
    { fieldname: "scientificActivity[academicActivities][bookTranslations][1][proof]" },
  ]);
  assert.ok(proofPaths.has("scientificActivity.academicActivities.bookTranslations.1"));
  const multipartSubmit = superiorityValidators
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
  const multipartUpdate = superiorityValidators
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
  const multipartUpdateNoProof = superiorityValidators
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

  const missingTitle = superiorityValidators.createHumanApplicationSchema.safeParse(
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
  const doc = new SuperiorityApplication({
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
    "../../../validators/superiority/human/applicationValidators",
    "../../../validators/superiority/humanApplicationValidators",
    "../../../middleware/validate",
    "../../../subschemas/superiority/human/councilResearchEntry",
    "../../../subschemas/superiority/human/internationalResearchEntry",
    "../../../models/superiority/human/application",
    "../../../utils/superiority/human/researchSubmitRules",
    "../../../utils/superiority/human/scoringCore",
    "../../../utils/superiority/human/scoringConfig",
    "../../../utils/superiority/human/files",
    "../../../utils/superiority/human/multer",
    "../../../utils/superiority/human/academicRefs",
    "../../../utils/superiority/human/awardStatus",
    "../../../utils/superiority/human/judgeProgress",
    "../../../utils/superiority/human/effectiveStatus",
    "../../../utils/superiority/human/fieldErrors",
    "../../../utils/superiority/human/communityActivities",
    "../../../utils/superiority/human/researchEnums",
    "../../../utils/superiority/human/pdfRender",
    "../../../controller/superiority/human/applicationFactory",
    "../../../controller/superiority/human/application",
    "../../../formRules/superiority/human",
    "../../../utils/superiority/human/applicationStatus",
  ];
  for (const modulePath of modules) assert.ok(require(modulePath), modulePath);
});
