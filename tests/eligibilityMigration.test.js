process.env.JWT_SECRET ||= "test-secret";
process.env.PDF_PREWARM = "0";

/**
 * ترحيل قفل الخمس سنوات (scripts/migrateEligibilityLocks.js) — §4.7/§4.8.
 * buildPlan دالة نقية: dry-run لا يغيّر المدخلات، وapply مرتين بنفس النتيجة.
 */
const assert = require("node:assert/strict");
const { test } = require("node:test");
const mongoose = require("mongoose");

const { buildPlan, applyPlan } = require("../scripts/migrateEligibilityLocks");

const oid = () => new mongoose.Types.ObjectId().toString();

const fixture = () => {
  const user1 = oid();
  const user2 = oid();
  const user3 = oid();
  const user4 = oid();
  const prize = oid();
  const sector = oid();
  const participationId = oid();

  const eligibilityDocs = [
    // 1) لها مشاركة → تُرحَّل للشكل الجديد على نفس الـ_id
    {
      _id: oid(),
      userId: user1,
      lastParticipationYear: 2024,
      nextEligibleYear: 2029,
      lastParticipationId: participationId,
      bookedAt: null,
      bookingExpiresAt: null,
      active: true,
      createdAt: new Date("2024-02-01T00:00:00Z"),
      updatedAt: new Date("2024-02-01T00:00:00Z"),
    },
    // 2) بلا مشاركة وبلا حجز → بلا معنى، تُحذف
    {
      _id: oid(),
      userId: user2,
      lastParticipationYear: null,
      nextEligibleYear: null,
      lastParticipationId: null,
      bookedAt: null,
      bookingExpiresAt: null,
      active: true,
      createdAt: new Date("2024-03-01T00:00:00Z"),
      updatedAt: new Date("2024-03-01T00:00:00Z"),
    },
    // 3) حجز بلا مشاركة → «محتاجة تحديد جائزة وقطاع»، لا تُلمس
    {
      _id: oid(),
      userId: user3,
      lastParticipationYear: null,
      nextEligibleYear: null,
      lastParticipationId: null,
      bookedAt: new Date("2026-01-01T00:00:00Z"),
      bookingExpiresAt: new Date("2026-01-01T00:05:00Z"),
      active: true,
      createdAt: new Date("2026-01-01T00:00:00Z"),
      updatedAt: new Date("2026-01-01T00:00:00Z"),
    },
  ];

  const participationDocs = [
    {
      _id: participationId,
      userId: user1,
      prizeId: prize,
      sectorId: sector,
      submissionYear: 2024,
    },
  ];

  const exceptionLockDocs = [
    // 4) قفل استثنائي نشط بلا مستند أهلية مقابل → يُنشأ origin:'exception'
    {
      _id: oid(),
      applicant: user4,
      prize,
      sector,
      lastParticipationYear: 2026,
      nextEligibleYear: 2031,
      reason: "قرار لجنة",
      active: true,
      createdAt: new Date("2026-05-01T00:00:00Z"),
      updatedAt: new Date("2026-05-01T00:00:00Z"),
    },
  ];

  return { user1, user2, user3, user4, prize, sector, eligibilityDocs, participationDocs, exceptionLockDocs };
};

test("migration plan: migrates by participation, deletes meaningless, flags booked-only, converts active exception locks", () => {
  const f = fixture();
  const plan = buildPlan(f);

  assert.equal(plan.report.migrated.length, 1);
  assert.equal(plan.report.migrated[0].prizeId, f.prize);
  assert.equal(plan.report.migrated[0].sectorId, f.sector);
  assert.equal(plan.report.migrated[0].lastParticipationYear, 2024);
  assert.equal(plan.report.migrated[0].nextEligibleYear, 2029);
  assert.equal(plan.report.migrated[0].id, f.eligibilityDocs[0]._id, "same _id");

  assert.deepEqual(
    plan.report.deletedMeaningless.map((row) => row.id),
    [f.eligibilityDocs[1]._id],
  );

  assert.equal(plan.report.needsManual.length, 1);
  assert.equal(plan.report.needsManual[0].id, f.eligibilityDocs[2]._id);

  assert.equal(plan.report.createdFromExceptions.length, 1);
  assert.equal(plan.report.createdFromExceptions[0].lastParticipationYear, 2026);
  assert.equal(plan.report.createdFromExceptions[0].nextEligibleYear, 2031);

  const migratedDoc = plan.plannedDocs.find((doc) => doc._id === f.eligibilityDocs[0]._id);
  assert.equal(migratedDoc.origin, "submission");
  assert.equal(migratedDoc.prizeId, f.prize);
  assert.equal(migratedDoc.sectorId, f.sector);

  const createdDoc = plan.plannedDocs.find((doc) => doc.origin === "exception");
  assert.ok(createdDoc, "exception doc planned");
  assert.equal(String(createdDoc.userId), f.user4);
  assert.equal(createdDoc.reason, "قرار لجنة");

  // المستند المحجوز بلا مشاركة لم يُلمس: لا عملية عليه
  assert.ok(!plan.operations.some((op) => op.id === f.eligibilityDocs[2]._id));
});

test("migration plan: dry-run does not mutate its inputs", () => {
  const f = fixture();
  const snapshot = JSON.parse(JSON.stringify(f));
  buildPlan(f);
  assert.deepEqual(JSON.parse(JSON.stringify(f)), snapshot);
});

test("migration plan: newer exception lock wins over existing trio doc; older one is skipped", () => {
  const user = oid();
  const prize = oid();
  const sector = oid();
  const existing = {
    _id: oid(),
    userId: user,
    prizeId: prize,
    sectorId: sector,
    lastParticipationYear: 2024,
    nextEligibleYear: 2029,
    lastParticipationYear: 2024,
    nextEligibleYear: 2029,
    origin: "submission",
    active: true,
    createdAt: new Date("2024-01-01T00:00:00Z"),
    updatedAt: new Date("2024-01-01T00:00:00Z"),
  };
  const olderLock = {
    _id: oid(),
    applicant: user,
    prize,
    sector,
    lastParticipationYear: 2023,
    nextEligibleYear: 2028,
    active: true,
    createdAt: new Date("2023-06-01T00:00:00Z"),
    updatedAt: new Date("2023-06-01T00:00:00Z"),
  };
  const newerLock = {
    _id: oid(),
    applicant: user,
    prize,
    sector,
    lastParticipationYear: 2026,
    nextEligibleYear: 2031,
    reason: "استثناء جديد",
    active: true,
    createdAt: new Date("2026-06-01T00:00:00Z"),
    updatedAt: new Date("2026-06-01T00:00:00Z"),
  };

  const plan = buildPlan({ eligibilityDocs: [existing], participationDocs: [], exceptionLockDocs: [olderLock, newerLock] });
  const doc = plan.plannedDocs.find((row) => row._id === existing._id);
  assert.equal(doc.origin, "exception");
  assert.equal(doc.lastParticipationYear, 2026);
  assert.equal(doc.nextEligibleYear, 2031);
  assert.equal(plan.report.mergedFromExceptions.length, 2);
  assert.equal(plan.report.mergedFromExceptions[0].kept, "eligibility");
  assert.equal(plan.report.mergedFromExceptions[1].kept, "exception");
});

test("migration plan: competing active docs for one trio keep the newest updatedAt only", () => {
  const user = oid();
  const prize = oid();
  const sector = oid();
  const older = {
    _id: oid(), userId: user, prizeId: prize, sectorId: sector,
    lastParticipationYear: 2020, nextEligibleYear: 2025, origin: "submission", active: true,
    createdAt: new Date("2020-01-01T00:00:00Z"), updatedAt: new Date("2020-01-01T00:00:00Z"),
  };
  const newer = {
    _id: oid(), userId: user, prizeId: prize, sectorId: sector,
    lastParticipationYear: 2024, nextEligibleYear: 2029, origin: "submission", active: true,
    createdAt: new Date("2024-01-01T00:00:00Z"), updatedAt: new Date("2024-01-01T00:00:00Z"),
  };
  const plan = buildPlan({ eligibilityDocs: [older, newer], participationDocs: [], exceptionLockDocs: [] });
  assert.equal(plan.report.conflicts.length, 1);
  assert.equal(plan.report.conflicts[0].keptId, newer._id);
  assert.deepEqual(plan.report.conflicts[0].deactivatedIds, [older._id]);
  assert.equal(plan.plannedDocs.find((d) => d._id === older._id).active, false);
  assert.equal(plan.plannedDocs.find((d) => d._id === newer._id).active, true);
});

test("migration apply: running the plan twice yields no further operations (idempotent)", async () => {
  const f = fixture();
  const store = new Map(f.eligibilityDocs.map((doc) => [doc._id, { ...doc }]));
  let dropped = false;
  const adapter = {
    updateEligibility: async (id, set) => {
      const row = store.get(id);
      assert.ok(row, `update target ${id} exists`);
      Object.assign(row, set);
    },
    createEligibility: async (doc) => {
      assert.ok(!store.has(doc._id), "create does not duplicate");
      store.set(doc._id, { ...doc });
    },
    deleteEligibility: async (id) => {
      store.delete(id);
    },
    dropExceptionLocks: async () => {
      dropped = true;
    },
  };

  const first = buildPlan(f);
  await applyPlan(adapter, first, { dropExceptionLocks: true });
  assert.equal(dropped, true);
  assert.equal(store.has(f.eligibilityDocs[1]._id), false, "meaningless doc deleted");

  // تشغيل ثانٍ على الحالة الجديدة (exceptionlocks أُسقطت): صفر عمليات
  const second = buildPlan({
    eligibilityDocs: [...store.values()],
    participationDocs: f.participationDocs,
    exceptionLockDocs: [],
  });
  assert.equal(second.operations.length, 0, JSON.stringify(second.operations));
});
