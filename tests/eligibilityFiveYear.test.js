process.env.JWT_SECRET ||= "test-secret";
process.env.PDF_PREWARM = "0";

/**
 * قيد التقديم — خمس سنوات.
 * القاعدة: تقديم 2025 ⇒ منع 2026–2029 ⇒ السماح من 1 يناير 2030 (بتوقيت القاهرة).
 */

const assert = require("node:assert/strict");
const { test } = require("node:test");

const {
  decisionFromEligibilityDoc,
  checkApplicantEligibility,
  isStaleBooking,
  RESTRICTION_YEARS,
  BOOKING_TTL_SECONDS,
} = require("../services/eligibilityService");

const eligibilityDocFor = (lastParticipationYear) => ({
  _id: "elig-1",
  userId: "u1",
  prizeId: "prize-sup",
  sectorId: "sector-general",
  lastParticipationYear,
  nextEligibleYear: lastParticipationYear + RESTRICTION_YEARS,
  lastParticipationYear: lastParticipationYear,
  nextEligibleYear: lastParticipationYear + RESTRICTION_YEARS,
  lastParticipationId: "participation-1",
  origin: "submission",
  active: true,
});
const decide = (lastParticipationYear, at) => decisionFromEligibilityDoc(eligibilityDocFor(lastParticipationYear), at);
const { isCountedStatus, COUNTED_APPLICATION_STATUSES } = require("../config/eligibility");
const { makeEligibilityGate } = require("../middleware/eligibilityGate");
const { startOfYearInTimeZone } = require("../utils/timeZone");

const reqOf = (overrides = {}) => ({
  method: "POST",
  user: { _id: "u1", role: "applicant" },
  body: {},
  ...overrides,
});

const resOf = () => {
  const handlers = {};
  const res = {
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
    fire(event) {
      handlers[event]?.();
    },
  };
  return res;
};

const runGate = async ({ gate, req, res }) => {
  let nextCalled = false;
  await gate(req, res, () => {
    nextCalled = true;
  });
  return nextCalled;
};

// ── 1) القرار من مستند الأهلية: 2025 → 2026/2027/2029 ممنوع، 2030 مسموح ──
test("five-year restriction: 2025 blocks 2026, 2027 and 2029 and allows 2030", () => {
  assert.equal(RESTRICTION_YEARS, 5);
  for (const year of [2026, 2027, 2029]) {
    const result = decide(2025, new Date(`${year}-06-15T12:00:00Z`));
    assert.equal(result.eligible, false, `${year} must be blocked`);
    assert.equal(result.nextEligibleYear, 2030);
    assert.equal(result.reason, "LOCK_ACTIVE");
  }
  const allowed = decide(2025, new Date("2030-06-15T12:00:00Z"));
  assert.equal(allowed.eligible, true);
  assert.equal(allowed.nextEligibleYear, 2030);
  assert.equal(allowed.reason, "LOCK_RELEASED");
});

test("five-year restriction: the allowed year starts at 1 January 00:00 Africa/Cairo", () => {
  const start2030 = startOfYearInTimeZone(2030, "Africa/Cairo");
  assert.equal(start2030.toISOString(), "2029-12-31T22:00:00.000Z");

  const justBefore = decide(2025, new Date("2029-12-31T21:59:00Z"));
  assert.equal(justBefore.eligible, false, "still 2029 in Cairo");

  const atMidnight = decide(2025, new Date("2029-12-31T22:00:00Z"));
  assert.equal(atMidnight.eligible, true, "2030 started in Cairo");
});

test("five-year restriction: a user with no eligibility doc is eligible", () => {
  const result = decisionFromEligibilityDoc(null, new Date("2026-01-01"));
  assert.equal(result.eligible, true);
  assert.equal(result.nextEligibleYear, null);
  assert.equal(result.reason, "NO_LOCK");
});

test("five-year restriction: a nextEligibleYear already reached allows despite an active doc", () => {
  const doc = { ...eligibilityDocFor(2020) };
  const result = decisionFromEligibilityDoc(doc, new Date("2027-06-01T12:00:00Z"));
  assert.equal(result.eligible, true);
  assert.equal(result.reason, "LOCK_RELEASED");
});

// ── 2) سياسة الحالات: المسودة لا تُحتسب ──
test("five-year restriction: drafts are not counted, submitted statuses are", () => {
  assert.equal(isCountedStatus("draft"), false);
  assert.equal(isCountedStatus("pending"), true);
  assert.equal(isCountedStatus("under_review"), true);
  assert.equal(isCountedStatus("evaluated"), true);
  assert.ok(COUNTED_APPLICATION_STATUSES.includes("under_review"));
  // الحالات غير الموجودة في الجوائز الست لا تُحتسب تلقائيًا
  assert.equal(isCountedStatus("finished"), false);
  assert.equal(isCountedStatus("grievance"), false);
  assert.equal(isCountedStatus(undefined), false);
});

test("five-year restriction: a rejection after arbitration does not undo the restriction", () => {
  // لا توجد حالة «مرفوض» للطلب؛ الطلب المُقيَّم يبقى محتسبًا بغض النظر عن النتيجة
  assert.equal(isCountedStatus("evaluated"), true);
  const result = decide(2025, new Date("2028-04-01T12:00:00Z"));
  assert.equal(result.eligible, false);
});

test("five-year restriction: a second application on the same sub-award in the same year is blocked", () => {
  assert.equal(BOOKING_TTL_SECONDS > 0, true);
  // التقديم في 2030 على جائزة فرعية يغلقها في 2030 نفسها حتى 2034، ويعيد فتحها في 2035.
  // (جائزة فرعية أخرى في السنة نفسها مسموحة لأن مستند الأهلية لها غير موجود — انظر اختبارات القبول.)
  const sameYear = decide(2030, new Date("2030-09-01T12:00:00Z"));
  assert.equal(sameYear.eligible, false, "a repeat on the same sub-award in 2030 is blocked");
  assert.equal(sameYear.sameYearRepeat, true);
  assert.equal(sameYear.nextEligibleYear, 2035);

  // السنة التالية تبدأ المنع الجديد
  for (const year of [2031, 2032, 2033, 2034]) {
    const blocked = decide(2030, new Date(`${year}-05-01T12:00:00Z`));
    assert.equal(blocked.eligible, false, `${year} must be blocked after a 2030 submission`);
  }
  const allowedAgain = decide(2030, new Date("2035-01-01T00:00:00Z"));
  assert.equal(allowedAgain.eligible, true);
});

test("five-year restriction: stale booking detection requires a missing participation", () => {
  const expired = { lastParticipationYear: 2025, bookingExpiresAt: new Date("2025-01-01T09:05:00Z") };
  const now = new Date("2025-06-01T00:00:00Z");
  assert.equal(isStaleBooking(expired, null, now), true);
  assert.equal(
    isStaleBooking(expired, { submissionYear: 2025 }, now),
    false,
    "a recorded participation keeps the lock meaningful",
  );
  assert.equal(
    isStaleBooking({ ...expired, bookingExpiresAt: new Date("2025-07-01T00:00:00Z") }, null, now),
    false,
    "a booking inside its TTL is not stale",
  );
  assert.equal(isStaleBooking({ lastParticipationYear: 2025 }, null, now), false);
});

// ── 3) مستند الأهلية للجائزة الفرعية نفسها يُقرأ وحده، والاستعلام مقيّد بـ(prize + sector) ──
test("five-year restriction: the eligibility doc on the same sub-award decides the block", async () => {
  let capturedFilter = null;
  const EligibilityModel = {
    findOne: (filter) => {
      capturedFilter = filter;
      return { sort: () => ({ lean: async () => eligibilityDocFor(2025) }) };
    },
  };
  const result = await checkApplicantEligibility("u1", {
    at: new Date("2027-01-01"),
    prizeId: "prize-sup",
    sectorId: "sector-general",
    EligibilityModel,
  });
  assert.deepEqual(capturedFilter, {
    userId: "u1",
    prizeId: "prize-sup",
    sectorId: "sector-general",
    active: true,
  });
  assert.equal(result.lastParticipationYear, 2025);
  assert.equal(result.eligible, false);
  assert.equal(result.nextEligibleYear, 2030);
});

test("five-year restriction: without a sub-award scope there is no restriction", async () => {
  const EligibilityModel = {
    findOne: () => {
      throw new Error("must not query eligibility without a scope");
    },
  };
  const result = await checkApplicantEligibility("u1", {
    at: new Date("2027-01-01"),
    EligibilityModel,
  });
  assert.equal(result.eligible, true);
  assert.equal(result.lastParticipationYear, null);
  assert.equal(result.nextEligibleYear, null);
});

// ── 4) الحارس على المسارات ──
const blockedEligibility = {
  eligible: false,
  lastParticipationYear: 2025,
  nextEligibleYear: 2030,
  blockedUntil: new Date("2029-12-31T22:00:00Z"),
  lastParticipation: { applicationId: "app-1" },
};

test("eligibility gate: creating a new application (even a draft) is refused when blocked", async () => {
  let booked = 0;
  const gate = makeEligibilityGate({
    checkEligibility: async () => blockedEligibility,
    bookSlot: async () => {
      booked += 1;
      return { booked: true };
    },
  });
  const res = resOf();
  const nextCalled = await runGate({
    gate,
    req: reqOf({ body: { status: "draft" } }),
    res,
  });
  assert.equal(nextCalled, false);
  assert.equal(res.statusCode, 403);
  assert.equal(res.body.code, "APPLICANT_PARTICIPATION_RESTRICTED");
  assert.equal(res.body.nextEligibleYear, 2030);
  assert.equal(res.body.lastParticipationYear, 2025);
  assert.match(res.body.message, /2030/);
  assert.equal(booked, 0, "a draft does not consume a year");
});

test("eligibility gate: draft → pending submits and books the year atomically", async () => {
  let booked = 0;
  const gate = makeEligibilityGate({
    checkEligibility: async () => ({ ...blockedEligibility, eligible: true }),
    bookSlot: async () => {
      booked += 1;
      return { booked: true };
    },
  });
  const res = resOf();
  const nextCalled = await runGate({
    gate,
    req: reqOf({
      method: "PUT",
      body: { status: "pending" },
      _existingApplication: { status: "draft" },
    }),
    res,
  });
  assert.equal(nextCalled, true);
  assert.equal(booked, 1);
});

test("eligibility gate: editing an already-submitted application is not a new submission", async () => {
  let checked = 0;
  const gate = makeEligibilityGate({
    checkEligibility: async () => {
      checked += 1;
      return blockedEligibility;
    },
  });
  const res = resOf();
  const nextCalled = await runGate({
    gate,
    req: reqOf({
      method: "PUT",
      body: { status: "pending" },
      _existingApplication: { status: "pending" },
    }),
    res,
  });
  assert.equal(nextCalled, true);
  assert.equal(checked, 0);
});

test("eligibility gate: admins are not subject to the applicant restriction", async () => {
  const gate = makeEligibilityGate({
    checkEligibility: async () => blockedEligibility,
  });
  const res = resOf();
  const nextCalled = await runGate({
    gate,
    req: reqOf({ user: { _id: "admin-1", role: "admin" }, body: { status: "draft" } }),
    res,
  });
  assert.equal(nextCalled, true);
});

test("eligibility gate: a lost booking (concurrent submit) is refused with the allow year", async () => {
  const gate = makeEligibilityGate({
    checkEligibility: async () => ({ ...blockedEligibility, eligible: true }),
    bookSlot: async () => ({ booked: false }),
  });
  const res = resOf();
  const nextCalled = await runGate({
    gate,
    req: reqOf({ body: { status: "pending" } }),
    res,
  });
  assert.equal(nextCalled, false);
  assert.equal(res.statusCode, 403);
  assert.equal(res.body.nextEligibleYear, 2030);
});

test("eligibility gate: the reservation is released when the request fails afterwards", async () => {
  let released = 0;
  const gate = makeEligibilityGate({
    checkEligibility: async () => ({ ...blockedEligibility, eligible: true }),
    bookSlot: async () => ({ booked: true }),
    releaseSlot: async () => {
      released += 1;
    },
  });
  const res = resOf();
  await runGate({ gate, req: reqOf({ body: { status: "pending" } }), res });
  res.status(400).json({ success: false });
  res.fire("finish");
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(released, 1);
});

test("eligibility gate: the check follows the application owner, not the actor", async () => {
  let checkedUser = null;
  const gate = makeEligibilityGate({
    checkEligibility: async (userId) => {
      checkedUser = userId;
      return blockedEligibility;
    },
  });
  const res = resOf();
  const nextCalled = await runGate({
    gate,
    req: reqOf({
      method: "PUT",
      user: { _id: "admin-1", role: "admin" },
      body: { status: "pending" },
      _existingApplication: { status: "draft", applicantId: "applicant-9" },
    }),
    res,
  });
  assert.equal(checkedUser, "applicant-9", "the applicant is checked, not the admin");
  assert.equal(nextCalled, false);
  assert.equal(res.statusCode, 403);
});

test("eligibility gate: the booking is retried once after a stale lock was released", async () => {
  let attempts = 0;
  const gate = makeEligibilityGate({
    checkEligibility: async () => ({ ...blockedEligibility, eligible: true }),
    bookSlot: async () => {
      attempts += 1;
      return { booked: attempts > 1 };
    },
  });
  const res = resOf();
  const nextCalled = await runGate({ gate, req: reqOf({ body: { status: "pending" } }), res });
  assert.equal(nextCalled, true);
  assert.equal(attempts, 2);
});

test("eligibility gate: a successful submit keeps the booking", async () => {
  let released = 0;
  const gate = makeEligibilityGate({
    checkEligibility: async () => ({ ...blockedEligibility, eligible: true }),
    bookSlot: async () => ({ booked: true }),
    releaseSlot: async () => {
      released += 1;
    },
  });
  const res = resOf();
  await runGate({ gate, req: reqOf({ body: { status: "pending" } }), res });
  res.status(201).json({ success: true });
  res.fire("finish");
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(released, 0);
});
