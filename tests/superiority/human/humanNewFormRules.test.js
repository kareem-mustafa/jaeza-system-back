process.env.JWT_SECRET ||= "test-secret";
process.env.PDF_PREWARM = "0";

const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const { test } = require("node:test");

const config = require("../../../utils/superiority/human/scoring");
const {
  normalizeEvaluation,
  COUNCIL_TABLE,
  INTERNATIONAL_TABLE,
  assertTotals,
} = config;
const {
  validateAndRecompute,
} = require("../../../services/exceptionEvaluationService");
const {
  buildApplicationValidators,
} = require("../../../validators/superiority/human/applicationValidators");
const superiorityHumanValidators = require("../../../validators/superiority/humanApplicationValidators");
const { FORMS } = require("../../../config/formRules");

const oid = () => new mongoose.Types.ObjectId().toString();

test("superiority-human new form: limits are 55 (20+35) + 45 = 100", () => {
  assert.deepEqual(assertTotals(), { sectionA: 55, sectionB: 45, final: 100 });
  assert.equal(config.limits.councilCap, 20);
  assert.equal(config.limits.internationalCap, 35);
  assert.equal(config.limits.publishing, 55);
  assert.equal(config.limits.activity.total, 45);
  assert.equal(config.limits.finalScore, 100);
  assert.equal(config.limits.councilMaxResearches, 4);
  assert.equal(config.limits.internationalMaxResearches, 5);
  assert.equal(config.limits.researchYearsWindow, 5);
  assert.deepEqual(
    config.activityItems.map((item) => item.max),
    [7, 7, 7, 7, 7, 10],
  );
});

test("superiority-human new form: council and international tables match the form", () => {
  assert.deepEqual(COUNCIL_TABLE, {
    "7": { true: 5, false: 4 },
    "5-6": { true: 4, false: 3 },
    "3-4": { true: 3, false: 2 },
    "1-2": { true: 2, false: 1 },
  });
  assert.deepEqual(INTERNATIONAL_TABLE, {
    q1: {
      "وحيد": { true: 7, false: 6 },
      "مراسل": { true: 6, false: 5 },
      "مشارك": { true: 5.5, false: 4.5 },
    },
    q2: {
      "وحيد": { true: 6, false: 5 },
      "مراسل": { true: 5, false: 4 },
      "مشارك": { true: 4.5, false: 3.5 },
    },
    q3: {
      "وحيد": { true: 5, false: 4 },
      "مراسل": { true: 4, false: 3 },
      "مشارك": { true: 3.5, false: 2.5 },
    },
    q4: {
      "وحيد": { true: 4, false: 3 },
      "مراسل": { true: 3, false: 2 },
      "مشارك": { true: 2.5, false: 1.5 },
    },
  });
});

test("superiority-human new form: Q1-Q4 role mapping (single/corresponding/co-author) and decimals", () => {
  const roleOf = (role) => ({ "وحيد": 2, "مراسل": 1, "مشارك": 0.5 })[role];

  for (const quartile of ["q1", "q2", "q3", "q4"]) {
    for (const role of ["وحيد", "مراسل", "مشارك"]) {
      for (const isSpecialized of [true, false]) {
        const total = INTERNATIONAL_TABLE[quartile][role][String(isSpecialized)];
        const researchScore = total - roleOf(role);
        assert.ok(
          researchScore >= 0 && researchScore <= 5,
          `${quartile}/${role}/${isSpecialized} researchScore within 5`,
        );
        const recomposed =
          Math.round((researchScore + roleOf(role)) * 100) / 100;
        assert.equal(recomposed, total);
      }
    }
  }

  // وحيد=2، مراسل=1، مشارك=0.5 — والدرجات الناتجة تشمل كسور الاستمارة.
  assert.deepEqual(
    ["q1", "q2", "q3", "q4"].map(
      (quartile) => INTERNATIONAL_TABLE[quartile]["مشارك"][String(false)],
    ),
    [4.5, 3.5, 2.5, 1.5],
  );
  assert.ok(
    [1.5, 2.5, 3.5, 4.5, 5.5].every((value) =>
      Object.values(INTERNATIONAL_TABLE).some((row) =>
        Object.values(row).some(
          (roleValues) => roleValues.true === value || roleValues.false === value,
        ),
      ),
    ),
  );

  // تطبيق فعلي: بحث Q1 مشارك متخصصة = 5 + 0.5 = 5.5، وQ4 مشارك غير متخصصة = 1 + 0.5 = 1.5.
  const idA = oid();
  const idB = oid();
  const application = {
    createdAt: new Date("2026-12-14T00:00:00.000Z"),
    councilApprovedResearch: [],
    internationalResearchEvaluation: [
      { _id: idA, publishDate: new Date("2025-01-01T00:00:00.000Z") },
      { _id: idB, publishDate: new Date("2025-01-01T00:00:00.000Z") },
    ],
  };
  const ev = normalizeEvaluation(
    {
      councilApproved: [],
      researchScores: [
        { researchId: idA, researchScore: 5, researcherRoleScore: 0.5 },
        { researchId: idB, researchScore: 1, researcherRoleScore: 0.5 },
      ],
    },
    application,
    config,
  );
  assert.equal(ev.internationalResearchScore, 7);
  assert.equal(ev.finalScore, 7);
});

test("superiority-human new form: decimals and section/item/final caps", () => {
  const ev = normalizeEvaluation(
    {
      councilApprovedResearchScore: 19.5,
      internationalResearchScore: 34.5,
      scientificActivity: {
        awardsGrantsPatents: 7,
        scientificBodyMembership: 7,
        conferenceParticipation: 7,
        thesisSupervision: 7,
        combinedGroupScore: 7,
        block6: 10,
      },
    },
    {},
    config,
  );
  assert.equal(ev.councilApprovedResearchScore, 19.5);
  assert.equal(ev.internationalResearchScore, 34.5);
  assert.equal(ev.scientificActivity.total, 45);
  assert.equal(ev.finalScore, 99);

  const capped = normalizeEvaluation(
    {
      councilApprovedResearchScore: 999,
      internationalResearchScore: 999,
      scientificActivity: Object.fromEntries(
        config.activityItems.map((item) => [item.key, item.max + 50]),
      ),
    },
    {},
    config,
  );
  assert.equal(capped.councilApprovedResearchScore, 20);
  assert.equal(capped.internationalResearchScore, 35);
  assert.equal(capped.scientificActivity.total, 45);
  assert.equal(capped.finalScore, 100);
});

test("superiority-human new form: rows derive scores, max 4 council and 5 international", () => {
  const createdAt = new Date("2026-12-14T00:00:00.000Z");
  const councilEntries = Array.from({ length: 5 }, () => ({
    _id: oid(),
    publishDate: new Date("2024-01-01T00:00:00.000Z"),
  }));
  const internationalEntries = Array.from({ length: 6 }, () => ({
    _id: oid(),
    publishDate: new Date("2024-01-01T00:00:00.000Z"),
  }));
  const application = {
    createdAt,
    councilApprovedResearch: councilEntries,
    internationalResearchEvaluation: internationalEntries,
  };

  const councilApproved = councilEntries.map((entry, index) => ({
    researchId: entry._id,
    researchScore: [5, 4, 3, 2, 1][index],
  }));
  const researchScores = internationalEntries.map((entry, index) => ({
    researchId: entry._id,
    researchScore: [5, 4, 3, 2, 1, 0.5][index],
    researcherRoleScore: 0.5,
  }));

  const ev = normalizeEvaluation(
    {
      // قيم مغلوطة من العميل يجب أن تُستبدل بالمشتق من الصفوف.
      councilApprovedResearchScore: 99,
      internationalResearchScore: 99,
      councilApproved,
      researchScores,
    },
    application,
    config,
  );

  // أفضل 4 من 5 لأبحاث المجلس: 5 + 4 + 3 + 2 = 14 (يُستبعد 1).
  assert.equal(ev.councilApprovedResearchScore, 14);
  // أفضل 5 من 6 للأبحاث الدولية: 5.5 + 4.5 + 3.5 + 2.5 + 1.5 = 17.5 (يُستبعد 1).
  assert.equal(ev.internationalResearchScore, 17.5);
  assert.equal(ev.finalScore, 31.5);
});

test("superiority-human new form: rows older than 5 years are excluded from scoring", () => {
  const createdAt = new Date("2026-12-14T00:00:00.000Z");
  const oldCouncil = { _id: oid(), publishDate: new Date("2021-12-13T00:00:00.000Z") };
  const recentCouncil = { _id: oid(), publishDate: new Date("2021-12-15T00:00:00.000Z") };
  const oldInternational = { _id: oid(), publishDate: new Date("2021-01-01T00:00:00.000Z") };
  const recentInternational = { _id: oid(), publishDate: new Date("2025-01-01T00:00:00.000Z") };
  const application = {
    createdAt,
    councilApprovedResearch: [oldCouncil, recentCouncil],
    internationalResearchEvaluation: [oldInternational, recentInternational],
  };

  const ev = normalizeEvaluation(
    {
      councilApproved: [
        { researchId: oldCouncil._id, researchScore: 5 },
        { researchId: recentCouncil._id, researchScore: 4 },
      ],
      researchScores: [
        { researchId: oldInternational._id, researchScore: 5, researcherRoleScore: 0.5 },
        { researchId: recentInternational._id, researchScore: 4, researcherRoleScore: 0.5 },
      ],
    },
    application,
    config,
  );

  assert.equal(ev.councilApprovedResearchScore, 4);
  assert.equal(ev.internationalResearchScore, 4.5);
});

test("superiority-human new form: validateAndRecompute enforces top-N and 5-year window", () => {
  const entry = {
    key: "superiority-human",
    Evaluation: require("../../../models/superiority/human/evaluation"),
    scoring: config,
  };
  const createdAt = new Date("2026-12-14T00:00:00.000Z");
  const councilEntries = Array.from({ length: 5 }, (_, i) => ({
    _id: oid(),
    publishDate: i === 0 ? new Date("2020-01-01T00:00:00.000Z") : new Date("2025-01-01T00:00:00.000Z"),
  }));
  const internationalEntries = Array.from({ length: 6 }, () => ({
    _id: oid(),
    publishDate: new Date("2025-01-01T00:00:00.000Z"),
  }));
  const application = {
    createdAt,
    councilApprovedResearch: councilEntries,
    internationalResearchEvaluation: internationalEntries,
  };
  const councilRows = councilEntries.map((entry, i) => ({
    researchId: entry._id,
    researchScore: [5, 4, 3, 2, 1][i],
  }));
  const internationalRows = internationalEntries.map((entry, i) => ({
    researchId: entry._id,
    researchScore: [5, 4, 3, 2, 1, 0.5][i],
    researcherRoleScore: [2, 1, 0.5, 0.5, 0.5, 0.5][i],
  }));
  const stored = {
    councilApprovedResearchScore: 20,
    internationalResearchScore: 35,
    councilApproved: councilRows,
    researchScores: internationalRows,
    scientificActivity: {
      total: 0,
      awardsGrantsPatents: 0,
      scientificBodyMembership: 0,
      conferenceParticipation: 0,
      thesisSupervision: 0,
      combinedGroupScore: 0,
      block6: 0,
    },
    finalScore: 55,
  };

  const { next } = validateAndRecompute(
    stored,
    {
      councilApproved: councilRows,
      researchScores: internationalRows,
    },
    entry,
    application,
  );

  // أبحاث المجلس: الصف الأول أقدم من 5 سنوات، والمتبقي 4 صفوف = 4+3+2+1 = 10.
  assert.equal(next.councilApprovedResearchScore, 10);
  // الأبحاث الدولية: أفضل 5 من 6 = 7 + 5 + 3.5 + 2.5 + 1.5 = 19.5.
  assert.equal(next.internationalResearchScore, 19.5);
  assert.equal(next.finalScore, 29.5);
});

test("superiority-human new form: application validators cap council at 4 and international at 5", () => {
  const awardId = oid();
  const emptyRows = (count) => Array.from({ length: count }, () => ({}));
  const validators = buildApplicationValidators({
    councilMaxEntries: 4,
    internationalMaxEntries: 5,
  });

  assert.equal(
    validators.createHumanApplicationSchema.safeParse({
      awardId,
      councilApprovedResearch: emptyRows(4),
      internationalResearchEvaluation: emptyRows(5),
    }).success,
    true,
  );

  const tooManyCouncil = validators.createHumanApplicationSchema.safeParse({
    awardId,
    councilApprovedResearch: emptyRows(5),
    internationalResearchEvaluation: emptyRows(1),
  });
  assert.equal(tooManyCouncil.success, false);
  assert.ok(
    tooManyCouncil.error.issues.some(
      (issue) =>
        issue.path.includes("councilApprovedResearch") &&
        String(issue.message).includes("4"),
    ),
  );

  const tooManyInternational = validators.createHumanApplicationSchema.safeParse({
    awardId,
    councilApprovedResearch: emptyRows(1),
    internationalResearchEvaluation: emptyRows(6),
  });
  assert.equal(tooManyInternational.success, false);
  assert.ok(
    tooManyInternational.error.issues.some(
      (issue) =>
        issue.path.includes("internationalResearchEvaluation") &&
        String(issue.message).includes("5"),
    ),
  );

  // المسار الفعلي لجائزة التفوق الإنساني يستخدم نفس الحدود.
  const actualTooManyCouncil = superiorityHumanValidators.createHumanApplicationSchema.safeParse({
    awardId,
    status: "draft",
    councilApprovedResearch: emptyRows(5),
    internationalResearchEvaluation: emptyRows(1),
  });
  assert.equal(actualTooManyCouncil.success, false);
  const actualTooManyInternational =
    superiorityHumanValidators.createHumanApplicationSchema.safeParse({
      awardId,
      status: "draft",
      councilApprovedResearch: emptyRows(1),
      internationalResearchEvaluation: emptyRows(6),
    });
  assert.equal(actualTooManyInternational.success, false);
});

test("superiority-human new form: evaluation payload accepts decimals and rejects section overflow", () => {
  const { buildEvaluationValidators } = require(
    "../../../validators/superiority/human/evaluationValidators",
  );
  const { createEvaluationSchema } = buildEvaluationValidators(config);
  const valid = createEvaluationSchema.safeParse({
    evaluation: {
      councilApprovedResearchScore: 19.5,
      internationalResearchScore: 34.5,
      scientificActivity: {
        awardsGrantsPatents: 0.5,
        scientificBodyMembership: 1.5,
        conferenceParticipation: 3.5,
        thesisSupervision: 4.5,
        combinedGroupScore: 5.5,
        block6: 7,
      },
      researchScores: [{ researchId: oid(), researchScore: 5, researcherRoleScore: 0.5 }],
    },
  });
  assert.equal(valid.success, true);

  assert.equal(
    createEvaluationSchema.safeParse({
      evaluation: { councilApprovedResearchScore: 20.5 },
    }).success,
    false,
  );
  assert.equal(
    createEvaluationSchema.safeParse({
      evaluation: { internationalResearchScore: 35.5 },
    }).success,
    false,
  );
});

test("superiority-human new form: form rules expose new section caps and item maxes", () => {
  const appRules = FORMS.superiorityHuman;
  assert.equal(appRules.maxEntries, 5);
  assert.equal(appRules.fields.internationalResearchEvaluation.maxItems, 5);
  assert.equal(appRules.fields.councilApprovedResearch.maxItems, 4);
  assert.ok(appRules.fields["councilApprovedResearch.*.councilRatingBand"]);
  assert.ok(appRules.fields["councilApprovedResearch.*.isSpecialized"]);
  assert.equal(appRules.fields["councilApprovedResearch.*.quartile"], undefined);

  const evaluationRules = FORMS.superiorityHumanEvaluation;
  assert.equal(evaluationRules.maxTotal, 100);
  assert.deepEqual(
    evaluationRules.groups.map((group) => [group.key, group.maxTotal]),
    [
      ["councilApprovedResearchScore", 55],
      ["scientificActivity", 45],
    ],
  );
  assert.equal(evaluationRules.fields.councilApprovedResearchScore.max, 20);
  assert.equal(evaluationRules.fields.internationalResearchScore.max, 35);
  assert.deepEqual(
    Object.fromEntries(
      Object.entries(evaluationRules.fields.scientificActivity.fields).map(
        ([key, field]) => [key, field.max],
      ),
    ),
    {
      awardsGrantsPatents: 7,
      scientificBodyMembership: 7,
      conferenceParticipation: 7,
      thesisSupervision: 7,
      combinedGroupScore: 7,
      block6: 10,
    },
  );
});
