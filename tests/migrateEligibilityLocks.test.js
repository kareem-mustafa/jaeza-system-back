process.env.JWT_SECRET ||= "test-secret";
process.env.PDF_PREWARM = "0";

/**
 * ترحيل الأقفال إلى applicanteligibilities (§4.7):
 * dry-run لا يكتب، و--apply مرتين بنفس النتيجة (idempotent)،
 * والمستندات الثلاثة القديمة حالاتها الثلاث، ودمج ExceptionLock النشطة.
 */

const assert = require("node:assert/strict");
const { test } = require("node:test");
const { buildPlan, applyPlan } = require("../scripts/migrateEligibilityLocks");

const clone = (value) => structuredClone(value);

const seedState = () => ({
  eligibilityDocs: [
    // (أ) لها مشاركة: ترحّل على نفس الـ_id بنطاق مشاركتها
    {
      _id: "e1",
      userId: "u1",
      lastParticipationYear: 2025,
      nextEligibleYear: 2030,
      lastParticipationId: "part1",
      bookedAt: null,
      bookingExpiresAt: null,
      active: true,
      createdAt: new Date("2025-03-01T00:00:00Z"),
      updatedAt: new Date("2025-03-01T00:00:00Z"),
    },
    // (ب) بلا مشاركة وبلا حجز: بلا معنى → تُحذف
    {
      _id: "e2",
      userId: "u2",
      lastParticipationYear: null,
      nextEligibleYear: null,
      lastParticipationId: null,
      bookedAt: null,
      bookingExpiresAt: null,
      active: true,
      createdAt: new Date("2025-01-01T00:00:00Z"),
      updatedAt: new Date("2025-01-01T00:00:00Z"),
    },
    // (ج) حجز بلا مشاركة: «محتاجة تحديد جائزة وقطاع» ولا تُلمس
    {
      _id: "e3",
      userId: "u3",
      lastParticipationYear: 2026,
      nextEligibleYear: 2031,
      lastParticipationId: null,
      bookedAt: new Date("2026-03-01T10:00:00Z"),
      bookingExpiresAt: new Date("2026-03-01T10:05:00Z"),
      active: true,
      createdAt: new Date("2026-03-01T10:00:00Z"),
      updatedAt: new Date("2026-03-01T10:00:00Z"),
    },
    // مستند بالشكل الجديد سيندمج معه قفل استثنائي أحدث
    {
      _id: "e4",
      userId: "u4",
      prizeId: "prize1",
      sectorId: "sector1",
      lastParticipationYear: 2024,
      nextEligibleYear: 2029,
      lastParticipationYear: 2024,
      nextEligibleYear: 2029,
      lastParticipationId: "partX",
      origin: "submission",
      active: true,
      createdAt: new Date("2024-03-01T00:00:00Z"),
      updatedAt: new Date("2024-06-01T00:00:00Z"),
    },
    // تعارضان نشطان لنفس الثلاثية: الأحدث (e6) يبقى
    {
      _id: "e5",
      userId: "u7",
      prizeId: "prize1",
      sectorId: "sector1",
      lastParticipationYear: 2020,
      nextEligibleYear: 2025,
      lastParticipationYear: 2020,
      nextEligibleYear: 2025,
      origin: "submission",
      active: true,
      updatedAt: new Date("2020-06-01T00:00:00Z"),
    },
    {
      _id: "e6",
      userId: "u7",
      prizeId: "prize1",
      sectorId: "sector1",
      lastParticipationYear: 2021,
      nextEligibleYear: 2026,
      lastParticipationYear: 2021,
      nextEligibleYear: 2026,
      origin: "submission",
      active: true,
      updatedAt: new Date("2021-06-01T00:00:00Z"),
    },
  ],
  participationDocs: [
    {
      _id: "part1",
      userId: "u1",
      prizeId: "prize1",
      sectorId: "sector1",
      submissionYear: 2025,
      submittedAt: new Date("2025-03-01T00:00:00Z"),
    },
  ],
  exceptionLockDocs: [
    {
      _id: "lock-u4",
      applicant: "u4",
      prize: "prize1",
      sector: "sector1",
      lastParticipationYear: 2025,
      nextEligibleYear: 2030,
      reason: "قرار لجنة",
      active: true,
      createdAt: new Date("2025-12-01T00:00:00Z"),
      updatedAt: new Date("2026-01-01T00:00:00Z"),
    },
    {
      _id: "lock-u5",
      applicant: "u5",
      prize: "prize2",
      sector: "sector2",
      lastParticipationYear: 2026,
      nextEligibleYear: 2031,
      active: true,
      createdAt: new Date("2026-02-01T00:00:00Z"),
      updatedAt: new Date("2026-02-01T00:00:00Z"),
    },
    {
      _id: "lock-u6",
      applicant: "u6",
      prize: "prize1",
      sector: "sector1",
      lastParticipationYear: 2020,
      nextEligibleYear: 2025,
      active: false,
      updatedAt: new Date("2025-01-01T00:00:00Z"),
    },
  ],
});

const makeAdapter = (state) => ({
  state,
  dropped: false,
  async updateEligibility(id, set) {
    const doc = state.eligibilityDocs.find((row) => String(row._id) === String(id));
    assert.ok(doc, `update target ${id} exists`);
    Object.assign(doc, clone(set));
    doc.updatedAt = new Date();
  },
  async createEligibility(doc) {
    state.eligibilityDocs.push(clone(doc));
  },
  async deleteEligibility(id) {
    state.eligibilityDocs = state.eligibilityDocs.filter(
      (row) => String(row._id) !== String(id),
    );
  },
  async dropExceptionLocks() {
    this.dropped = true;
    state.exceptionLockDocs = [];
  },
});

test("migration plan: dry-run describes every case and writes nothing", () => {
  const state = seedState();
  const before = clone(state);
  const plan = buildPlan(state);

  assert.equal(plan.report.counts.migrated, 1);
  assert.equal(plan.report.counts.deletedMeaningless, 1);
  assert.equal(plan.report.counts.needsManual, 1, "booking-only doc is flagged manual");
  assert.equal(plan.report.counts.createdFromExceptions, 1);
  assert.equal(plan.report.counts.mergedFromExceptions, 1);
  assert.equal(plan.report.counts.conflicts, 1);
  assert.equal(plan.report.skippedInactiveExceptionLocks.length, 1);
  assert.ok(plan.operations.length > 0, "dry-run still plans the operations");

  // الـdry-run لا يطبّق شيئًا على الحالة.
  assert.deepEqual(clone(state), before);
});

test("migration apply: migrates in place, merges locks, drops exceptionlocks, second run is a no-op", async () => {
  const state = seedState();
  const adapter = makeAdapter(state);

  const firstPlan = buildPlan(state);
  await applyPlan(adapter, firstPlan);
  assert.equal(adapter.dropped, true);
  assert.equal(state.exceptionLockDocs.length, 0);

  const byId = Object.fromEntries(state.eligibilityDocs.map((row) => [row._id, row]));

  // (أ) رحّلت على نفس الـ_id بنطاق المشاركة
  assert.equal(byId.e1.prizeId, "prize1");
  assert.equal(byId.e1.sectorId, "sector1");
  assert.equal(byId.e1.lastParticipationYear, 2025);
  assert.equal(byId.e1.nextEligibleYear, 2030);
  assert.equal(byId.e1.origin, "submission");

  // (ب) حُذفت
  assert.equal(byId.e2, undefined);

  // (ج) بقيت كما هي: حجز بلا مشاركة ينتظر تحديدًا يدويًا
  assert.equal(byId.e3.prizeId, undefined);
  assert.equal(byId.e3.bookedAt.toISOString(), "2026-03-01T10:00:00.000Z");

  // القفل الأحدث اندمج في المستند القائم بنفس الـ_id
  assert.equal(byId.e4.origin, "exception");
  assert.equal(byId.e4.lastParticipationYear, 2025);
  assert.equal(byId.e4.nextEligibleYear, 2030);
  assert.equal(byId.e4.reason, "قرار لجنة");

  // قفل بلا مستند سابق أُنشئ مستنده بنفس الـ_id
  assert.equal(byId["lock-u5"].origin, "exception");
  assert.equal(byId["lock-u5"].userId, "u5");
  assert.equal(byId["lock-u5"].nextEligibleYear, 2031);

  // التعارض: الأحدث نشط والآخر معطّل
  assert.equal(byId.e5.active, false);
  assert.equal(byId.e6.active, true);

  // التشغيل الثاني: لا عمليات إطلاقًا.
  const secondPlan = buildPlan(state);
  assert.equal(secondPlan.operations.length, 0, JSON.stringify(secondPlan.operations));
  const countsBefore = state.eligibilityDocs.length;
  await applyPlan(adapter, secondPlan);
  assert.equal(state.eligibilityDocs.length, countsBefore);
});
