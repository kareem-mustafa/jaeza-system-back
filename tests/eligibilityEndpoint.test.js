process.env.JWT_SECRET ||= "test-secret";
process.env.PDF_PREWARM = "0";

/**
 * Endpoint قرائي للأهلية: GET /eligibility?awardId=
 * نفس رسائل الـgate وقت الإرسال حرفيًا، لكن بحالة 200 وقيمة canApply.
 */

const assert = require("node:assert/strict");
const { test } = require("node:test");

const {
  makeEligibilityHandler,
  blockedPayload,
  duplicatePayload,
} = require("../middleware/eligibilityGate");

const AWARD_ID = "507f1f77bcf86cd799439011";

const reqOf = (overrides = {}) => ({
  user: { _id: "u1", role: "applicant" },
  query: { awardId: AWARD_ID },
  ...overrides,
});

const resOf = () => ({
  statusCode: 200,
  body: null,
  status(code) {
    this.statusCode = code;
    return this;
  },
  json(payload) {
    this.body = payload;
    return payload;
  },
});

const eligible = {
  eligible: true,
  nextEligibleYear: null,
  lastParticipationYear: null,
  blockedUntil: null,
};

const restricted = {
  eligible: false,
  nextEligibleYear: 2030,
  lastParticipationYear: 2025,
  blockedUntil: new Date("2030-01-01T00:00:00.000Z"),
  prizeId: "prize-sup",
  sectorId: "sector-general",
  prizeTitle: "جائزة الجامعة للتفوق",
  sectorTitle: "العلوم (علوم اساسية وهندسية - علوم زراعية وبيطرية - علوم طبية)",
};

test("eligibility endpoint: no prior participation -> canApply OK", async () => {
  const handler = makeEligibilityHandler({
    checkEligibility: async () => eligible,
    findSubAward: async () => null,
  });
  const res = resOf();
  await handler(reqOf(), res, () => assert.fail("next must not be called"));

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.canApply, true);
  assert.equal(res.body.code, "OK");
  assert.equal(res.body.nextEligibleYear, null);
  assert.equal(res.body.lastParticipationYear, null);
});

test("eligibility endpoint: already applied to the sub-award -> duplicate wording", async () => {
  const handler = makeEligibilityHandler({
    checkEligibility: async () => eligible,
    findSubAward: async () => ({ applicationId: "previous" }),
  });
  const res = resOf();
  await handler(reqOf(), res, () => assert.fail("next must not be called"));

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.canApply, false);
  assert.equal(res.body.code, "SUB_AWARD_ALREADY_APPLIED");
  // النص الحرفي نفسه الذي يرجعه الـgate وقت الإرسال.
  assert.equal(res.body.message, duplicatePayload().message);
  assert.equal(res.body.hint, duplicatePayload().hint);
});

test("eligibility endpoint: five-year restriction -> blocked wording with years", async () => {
  const handler = makeEligibilityHandler({
    checkEligibility: async () => restricted,
    findSubAward: async () => null,
  });
  const res = resOf();
  await handler(reqOf(), res, () => assert.fail("next must not be called"));

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.canApply, false);
  assert.equal(res.body.code, "APPLICANT_PARTICIPATION_RESTRICTED");
  assert.equal(res.body.message, blockedPayload(restricted).message);
  assert.equal(res.body.hint, blockedPayload(restricted).hint);
  assert.equal(res.body.nextEligibleYear, 2030);
  assert.equal(res.body.lastParticipationYear, 2025);
  assert.equal(res.body.blockedUntil, restricted.blockedUntil);
  assert.match(res.body.message, /جائزة الجامعة للتفوق/);
  assert.match(res.body.message, /العلوم/);
  assert.match(res.body.message, /فقط/, "the restriction applies to this sub-award only");
  assert.doesNotMatch(res.body.message, /جوائز الجامعة الثلاث/);
});

test("eligibility endpoint: duplicate takes precedence over the five-year restriction", async () => {
  const handler = makeEligibilityHandler({
    checkEligibility: async () => restricted,
    findSubAward: async () => ({ applicationId: "previous" }),
  });
  const res = resOf();
  await handler(reqOf(), res, () => {});

  assert.equal(res.body.code, "SUB_AWARD_ALREADY_APPLIED");
  assert.equal(res.body.nextEligibleYear, 2030);
});

test("eligibility endpoint: without awardId the duplicate check is skipped", async () => {
  let findCalled = false;
  const handler = makeEligibilityHandler({
    checkEligibility: async () => restricted,
    findSubAward: async () => {
      findCalled = true;
      return { applicationId: "previous" };
    },
  });
  const res = resOf();
  await handler(reqOf({ query: {} }), res, () => {});

  assert.equal(findCalled, false);
  assert.equal(res.body.code, "APPLICANT_PARTICIPATION_RESTRICTED");
});

test("eligibility endpoint: invalid awardId skips the duplicate check instead of throwing", async () => {
  const handler = makeEligibilityHandler({
    checkEligibility: async () => eligible,
    findSubAward: async () => assert.fail("must not be called with an invalid id"),
  });
  const res = resOf();
  let nextErr = null;
  await handler(reqOf({ query: { awardId: "not-an-object-id" } }), res, (err) => {
    nextErr = err;
  });

  assert.equal(nextErr, null);
  assert.equal(res.body.canApply, true);
});
