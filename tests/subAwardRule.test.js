process.env.JWT_SECRET ||= "test-secret";
process.env.PDF_PREWARM = "0";

/**
 * قاعدة الجائزة الفرعية: طلب واحد فقط لكل نسخة (awardId)،
 * وقيد الخمس سنوات لكل (نوع الجائزة + قطاعها) على حدة.
 */

const assert = require("node:assert/strict");
const { test } = require("node:test");

const { makeEligibilityGate } = require("../middleware/eligibilityGate");
const { findSubAwardApplication } = require("../services/eligibilityService");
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

test("sub-award rule: a second application on the same edition is refused", async () => {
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

test("sub-award rule: only the same edition counts as already applied, not the whole sub-award", async () => {
  const award2026 = "507f1f77bcf86cd7994390a1";
  const award2031 = "507f1f77bcf86cd7994390a3";
  const rows = [
    {
      applicationId: "app-2026",
      userId: "u1",
      awardId: award2026,
      prizeId: "prize-sup",
      sectorId: "sector-general",
      submissionYear: 2026,
    },
  ];
  const ParticipationModel = {
    findOne: (filter = {}) => {
      const matches = (row, key, value) => {
        if (value && typeof value === "object" && "$ne" in value) {
          return String(row[key]) !== String(value.$ne);
        }
        return String(row[key] ?? "") === String(value ?? "");
      };
      const found =
        rows.find((row) =>
          Object.entries(filter).every(([key, value]) => matches(row, key, value)),
        ) ?? null;
      return { lean: async () => found };
    },
  };

  const sameEdition = await findSubAwardApplication("u1", {
    awardId: award2026,
    ParticipationModel,
  });
  assert.equal(sameEdition?.applicationId, "app-2026");

  const laterEdition = await findSubAwardApplication("u1", {
    awardId: award2031,
    ParticipationModel,
  });
  assert.equal(laterEdition, null, "a later edition of the same sub-award is not a duplicate");
});

test("sub-award rule: participations are keyed by prize and sector", () => {
  const indexes = ApplicationParticipation.schema.indexes();
  const subAward = indexes.find(
    ([fields]) => fields.userId === 1 && fields.prizeId === 1 && fields.sectorId === 1,
  );
  assert.ok(subAward, "sub-award participation index exists");
});
