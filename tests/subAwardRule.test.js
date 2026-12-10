process.env.JWT_SECRET ||= "test-secret";
process.env.PDF_PREWARM = "0";

/**
 * قاعدة الجائزة الفرعية: طلب واحد فقط لكل (نوع الجائزة + قطاعها)،
 * وأي جائزة فرعية أخرى تتطلب مرور خمس سنوات.
 */

const assert = require("node:assert/strict");
const { test } = require("node:test");

const { makeEligibilityGate } = require("../middleware/eligibilityGate");
const ApplicationParticipation = require("../models/global/ApplicationParticipation");

const reqOf = (overrides = {}) => ({
  method: "POST",
  user: { _id: "u1", role: "applicant" },
  body: { awardId: "award-1" },
  ...overrides,
});

const resOf = () => {
  const handlers = {};
  return {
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
    on(event, handler) {
      handlers[event] = handler;
    },
  };
};

const eligibleResult = { eligible: true, lastParticipationYear: null, nextEligibleYear: null };

test("sub-award rule: a second application on the same sub-award is refused", async () => {
  const gate = makeEligibilityGate({
    checkEligibility: async () => eligibleResult,
    bookSlot: async () => ({ booked: true }),
    releaseSlot: async () => ({}),
    findSubAward: async () => ({ applicationId: "previous" }),
  });

  const res = resOf();
  let nextCalled = false;
  await gate(reqOf(), res, () => {
    nextCalled = true;
  });

  assert.equal(nextCalled, false);
  assert.equal(res.statusCode, 403);
  assert.equal(res.body.code, "SUB_AWARD_ALREADY_APPLIED");
});

test("sub-award rule: a first application on the sub-award passes", async () => {
  const gate = makeEligibilityGate({
    checkEligibility: async () => eligibleResult,
    bookSlot: async () => ({ booked: true }),
    releaseSlot: async () => ({}),
    findSubAward: async () => null,
  });

  const res = resOf();
  let nextCalled = false;
  await gate(reqOf(), res, () => {
    nextCalled = true;
  });

  assert.equal(nextCalled, true);
});

test("sub-award rule: the current application is excluded while editing", async () => {
  let captured = null;
  const gate = makeEligibilityGate({
    checkEligibility: async () => eligibleResult,
    bookSlot: async () => ({ booked: true }),
    releaseSlot: async () => ({}),
    findSubAward: async (_ownerId, options) => {
      captured = options;
      return null;
    },
  });

  const res = resOf();
  const appId = "507f1f77bcf86cd799439011";
  await gate(
    reqOf({
      method: "PUT",
      body: { status: "pending" },
      _existingApplication: { _id: appId, awardId: "award-1", status: "draft" },
    }),
    res,
    () => {},
  );

  assert.equal(String(captured.excludeApplicationId), appId);
  assert.equal(String(captured.awardId), "award-1");
});

test("sub-award rule: participations are keyed by prize and sector", () => {
  const indexes = ApplicationParticipation.schema.indexes();
  const subAward = indexes.find(
    ([fields]) => fields.userId === 1 && fields.prizeId === 1 && fields.sectorId === 1,
  );
  assert.ok(subAward, "sub-award participation index exists");
});
