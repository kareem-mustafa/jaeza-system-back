process.env.JWT_SECRET ||= "test-secret";
process.env.PDF_PREWARM = "0";

/**
 * قفل الخمس سنوات من applicanteligibilities فقط (§4.8):
 * قرار من مستند واحد، كتابة تلقائية عند التقديم على نفس المستند،
 * إضافة/تعديل استثناء إداري على نفس الـ_id، وحجز ينتهي بالـTTL.
 */

const assert = require("node:assert/strict");
const { test } = require("node:test");
const mongoose = require("mongoose");

const {
  checkApplicantEligibility,
  bookEligibilitySlot,
  releaseEligibilitySlot,
  upsertEligibilityFromSubmission,
  BOOKING_TTL_SECONDS,
} = require("../services/eligibilityService");

const oid = () => new mongoose.Types.ObjectId().toString();
const USER = oid();
const PRIZE = oid();
const SECTOR = oid();
const OTHER_PRIZE = oid();

const matches = (row, filter = {}) =>
  Object.entries(filter).every(([key, value]) => {
    if (key === "$or") return value.some((sub) => matches(row, sub));
    const current = row ? row[key] : undefined;
    if (value instanceof RegExp) return value.test(String(current || ""));
    if (value && typeof value === "object") {
      if ("$in" in value) return value.$in.map(String).includes(String(current));
      if ("$ne" in value) return String(current) !== String(value.$ne);
    }
    return String(current) === String(value);
  });

const makeEligibilityModel = (store = []) => {
  let seq = 0;
  const queryOf = (produce) => {
    const query = { sort: () => query, lean: async () => produce() };
    return query;
  };
  const sorted = (rows) =>
    [...rows].sort(
      (a, b) =>
        (b.nextEligibleYear || 0) - (a.nextEligibleYear || 0) ||
        new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0),
    );
  return {
    _store: store,
    find: (filter = {}) => queryOf(() => sorted(store.filter((row) => matches(row, filter)))),
    findOne: (filter = {}) =>
      queryOf(() => sorted(store.filter((row) => matches(row, filter)))[0] || null),
    findById: (id) =>
      queryOf(() => store.find((row) => String(row._id) === String(id)) || null),
    create: async (doc) => {
      const docs = Array.isArray(doc) ? doc : [doc];
      const created = docs.map((entry) => {
        const row = { _id: entry._id || oid(), createdAt: new Date(), updatedAt: new Date(), ...entry };
        store.push(row);
        return row;
      });
      return Array.isArray(doc) ? created : created[0];
    },
    findOneAndUpdate: async (filter, update, options = {}) => {
      const existing = sorted(store.filter((row) => matches(row, filter)))[0] || null;
      if (existing) {
        Object.assign(existing, update.$set || {});
        existing.updatedAt = new Date();
        return existing;
      }
      if (!options.upsert) return null;
      seq += 1;
      const created = {
        _id: `elig-new-${seq}`,
        ...(update.$setOnInsert || {}),
        ...filter,
        ...(update.$set || {}),
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      store.push(created);
      return created;
    },
    updateOne: async (filter, update) => {
      const existing = store.find((row) => matches(row, filter));
      if (!existing) return { matchedCount: 0 };
      Object.assign(existing, (update && update.$set) || {});
      existing.updatedAt = new Date();
      return { matchedCount: 1 };
    },
  };
};

const docRow = (overrides = {}) => ({
  _id: oid(),
  userId: USER,
  prizeId: PRIZE,
  sectorId: SECTOR,
  lastParticipationYear: 2025,
  nextEligibleYear: 2030,
  lastParticipationYear: 2025,
  nextEligibleYear: 2030,
  lastParticipationId: oid(),
  origin: "submission",
  active: true,
  bookedAt: null,
  bookingExpiresAt: null,
  ...overrides,
});

const at = (iso) => new Date(iso);

// ── قرار من مستند واحد ──
test("collection-only decision: no doc allows, active doc blocks, early-open and released allow", async () => {
  const throwingParticipation = {
    findOne: () => {
      throw new Error("participation must not be read for the decision");
    },
  };
  const empty = makeEligibilityModel([]);
  const noDoc = await checkApplicantEligibility(USER, {
    at: at("2027-06-01T12:00:00Z"),
    prizeId: PRIZE,
    sectorId: SECTOR,
    EligibilityModel: empty,
    ParticipationModel: throwingParticipation,
  });
  assert.equal(noDoc.eligible, true);
  assert.equal(noDoc.reason, "NO_LOCK");

  const blockedModel = makeEligibilityModel([docRow()]);
  const blocked = await checkApplicantEligibility(USER, {
    at: at("2027-06-01T12:00:00Z"),
    prizeId: PRIZE,
    sectorId: SECTOR,
    EligibilityModel: blockedModel,
    ParticipationModel: throwingParticipation,
  });
  assert.equal(blocked.eligible, false);
  assert.equal(blocked.reason, "LOCK_ACTIVE");
  assert.equal(blocked.nextEligibleYear, 2030);
  assert.equal(blocked.lastParticipationYear, 2025);
  assert.equal(blocked.blockedUntil.toISOString(), "2029-12-31T22:00:00.000Z");

  const otherTrio = await checkApplicantEligibility(USER, {
    at: at("2027-06-01T12:00:00Z"),
    prizeId: OTHER_PRIZE,
    sectorId: SECTOR,
    EligibilityModel: blockedModel,
  });
  assert.equal(otherTrio.eligible, true, "another prize is not blocked");

  const earlyModel = makeEligibilityModel([
    docRow({ nextEligibleYear: 2026 }),
  ]);
  const early = await checkApplicantEligibility(USER, {
    at: at("2027-06-01T12:00:00Z"),
    prizeId: PRIZE,
    sectorId: SECTOR,
    EligibilityModel: earlyModel,
  });
  assert.equal(early.eligible, true);
  assert.equal(early.reason, "LOCK_RELEASED");

  const released = await checkApplicantEligibility(USER, {
    at: at("2030-01-02T12:00:00Z"),
    prizeId: PRIZE,
    sectorId: SECTOR,
    EligibilityModel: blockedModel,
  });
  assert.equal(released.eligible, true);
  assert.equal(released.reason, "LOCK_RELEASED");
  assert.equal(released.nextEligibleYear, 2030);

  const inactiveModel = makeEligibilityModel([docRow({ active: false })]);
  const inactive = await checkApplicantEligibility(USER, {
    at: at("2027-06-01T12:00:00Z"),
    prizeId: PRIZE,
    sectorId: SECTOR,
    EligibilityModel: inactiveModel,
  });
  assert.equal(inactive.eligible, true);
});

// ── الكتابة عند التقديم على نفس المستند ──
test("submission upsert: creates the doc (+5 years), replays are idempotent, later submission reuses _id", async () => {
  const Model = makeEligibilityModel([]);
  const participation = {
    _id: oid(),
    prizeId: PRIZE,
    sectorId: SECTOR,
    submissionYear: 2026,
    submittedAt: at("2026-03-01T10:00:00Z"),
  };

  const created = await upsertEligibilityFromSubmission({
    userId: USER,
    submittedAt: participation.submittedAt,
    participation,
    EligibilityModel: Model,
  });
  assert.ok(created);
  assert.equal(created.origin, "submission");
  assert.equal(created.lastParticipationYear, 2026);
  assert.equal(created.nextEligibleYear, 2031);
  assert.equal(created.nextEligibleYear, 2031);
  assert.equal(String(created.lastParticipationId), String(participation._id));
  assert.equal(Model._store.length, 1);

  const blocked = await checkApplicantEligibility(USER, {
    at: at("2026-06-01T12:00:00Z"),
    prizeId: PRIZE,
    sectorId: SECTOR,
    EligibilityModel: Model,
  });
  assert.equal(blocked.eligible, false, "a second submission in the same period is refused");

  // إعادة نفس المشاركة (حفظ لاحق لنفس الطلب) لا تمدد السنوات ولا تنشئ مستندًا.
  const replay = await upsertEligibilityFromSubmission({
    userId: USER,
    submittedAt: at("2029-01-01T10:00:00Z"),
    participation: { ...participation, submittedAt: at("2029-01-01T10:00:00Z") },
    EligibilityModel: Model,
  });
  assert.equal(String(replay._id), String(created._id));
  assert.equal(replay.lastParticipationYear, 2026);
  assert.equal(Model._store.length, 1);

  // تقديم جديد بعد الإفراج يحدّث نفس المستند.
  const second = {
    _id: oid(),
    prizeId: PRIZE,
    sectorId: SECTOR,
    submissionYear: 2031,
    submittedAt: at("2031-03-01T10:00:00Z"),
  };
  const updated = await upsertEligibilityFromSubmission({
    userId: USER,
    submittedAt: second.submittedAt,
    participation: second,
    EligibilityModel: Model,
  });
  assert.equal(String(updated._id), String(created._id), "same doc");
  assert.equal(updated.lastParticipationYear, 2031);
  assert.equal(updated.nextEligibleYear, 2036);
  assert.equal(Model._store.length, 1);
});

test("submission upsert never touches an active exception doc", async () => {
  const exceptionDoc = docRow({
    origin: "exception",
    reason: "قرار لجنة",
    lastParticipationYear: 2025,
    nextEligibleYear: 2040,
    nextEligibleYear: 2040,
  });
  const Model = makeEligibilityModel([exceptionDoc]);
  const result = await upsertEligibilityFromSubmission({
    userId: USER,
    submittedAt: at("2027-03-01T10:00:00Z"),
    participation: {
      _id: oid(),
      prizeId: PRIZE,
      sectorId: SECTOR,
      submissionYear: 2027,
      submittedAt: at("2027-03-01T10:00:00Z"),
    },
    EligibilityModel: Model,
  });
  assert.equal(String(result._id), String(exceptionDoc._id));
  assert.equal(Model._store[0].origin, "exception");
  assert.equal(Model._store[0].nextEligibleYear, 2040, "exception years untouched");
  assert.equal(Model._store[0].reason, "قرار لجنة");
  assert.equal(Model._store.length, 1);
});

// ── الحجز والـTTL ──
test("booking: holds the trio inside its TTL, expires on read, and release without participation frees it", async () => {
  const Model = makeEligibilityModel([]);
  const t0 = at("2026-03-01T10:00:00Z");

  const first = await bookEligibilitySlot(USER, {
    at: t0,
    prizeId: PRIZE,
    sectorId: SECTOR,
    EligibilityModel: Model,
  });
  assert.equal(first.booked, true);
  assert.equal(Model._store.length, 1);
  assert.equal(Model._store[0].bookedAt.toISOString(), t0.toISOString());

  // الحجز وحده (بلا مشاركة بعد) لا يغلق الخمس سنوات في الفحص.
  const duringBooking = await checkApplicantEligibility(USER, {
    at: t0,
    prizeId: PRIZE,
    sectorId: SECTOR,
    EligibilityModel: Model,
  });
  assert.equal(duringBooking.eligible, true);

  const concurrent = await bookEligibilitySlot(USER, {
    at: new Date(t0.getTime() + 1000),
    prizeId: PRIZE,
    sectorId: SECTOR,
    EligibilityModel: Model,
  });
  assert.equal(concurrent.booked, false);
  assert.equal(concurrent.reason, "BOOKING_ACTIVE");

  // بعد انتهاء الـTTL يُلغى الحجز عند أول قراءة/حجز جديد.
  const afterTtl = new Date(t0.getTime() + BOOKING_TTL_SECONDS * 1000 + 1000);
  const rebooked = await bookEligibilitySlot(USER, {
    at: afterTtl,
    prizeId: PRIZE,
    sectorId: SECTOR,
    EligibilityModel: Model,
  });
  assert.equal(rebooked.booked, true, "expired booking can be taken again");
  assert.equal(
    Model._store.filter((row) => row.active !== false).length,
    1,
    "only one active doc for the trio",
  );

  // فك الحجز بعد فشل بلا مشاركة مسجلة: يحرر الثلاثية.
  await releaseEligibilitySlot(USER, {
    prizeId: PRIZE,
    sectorId: SECTOR,
    EligibilityModel: Model,
  });
  const afterRelease = await checkApplicantEligibility(USER, {
    at: afterTtl,
    prizeId: PRIZE,
    sectorId: SECTOR,
    EligibilityModel: Model,
  });
  assert.equal(afterRelease.eligible, true);
  assert.equal(afterRelease.reason, "NO_LOCK");
});

test("booking then a real submission: release clears only the booking, the lock stays", async () => {
  const Model = makeEligibilityModel([]);
  const t0 = at("2026-03-01T10:00:00Z");
  await bookEligibilitySlot(USER, { at: t0, prizeId: PRIZE, sectorId: SECTOR, EligibilityModel: Model });

  const participation = {
    _id: oid(),
    prizeId: PRIZE,
    sectorId: SECTOR,
    submissionYear: 2026,
    submittedAt: t0,
  };
  await upsertEligibilityFromSubmission({
    userId: USER,
    submittedAt: t0,
    participation,
    EligibilityModel: Model,
  });
  assert.equal(Model._store.length, 1, "submission linked onto the booking doc");

  await releaseEligibilitySlot(USER, { prizeId: PRIZE, sectorId: SECTOR, EligibilityModel: Model });
  const row = Model._store[0];
  assert.equal(row.active, true, "real lock kept");
  assert.equal(row.bookedAt, null);
  assert.equal(String(row.lastParticipationId), String(participation._id));

  const blocked = await checkApplicantEligibility(USER, {
    at: at("2028-01-01T12:00:00Z"),
    prizeId: PRIZE,
    sectorId: SECTOR,
    EligibilityModel: Model,
  });
  assert.equal(blocked.eligible, false);
  assert.equal(blocked.nextEligibleYear, 2031);
});

// ── CRUD الإداري على نفس المستند عبر الكنترولر ──
const makeFakeModel = (initialRows = []) => {
  const store = initialRows.map((row) => ({ ...row }));
  const queryOf = (produce) => ({
    lean: async () => produce(),
    sort: () => ({ lean: async () => produce() }),
  });
  return {
    _store: store,
    find: (filter = {}) => queryOf(() => store.filter((row) => matches(row, filter))),
    findOne: (filter = {}) =>
      queryOf(() => store.find((row) => matches(row, filter)) || null),
    findById: (id) =>
      queryOf(() => store.find((row) => String(row._id) === String(id)) || null),
    create: async (doc) => {
      const docs = Array.isArray(doc) ? doc : [doc];
      const created = docs.map((entry) => {
        const row = { _id: entry._id || oid(), createdAt: new Date(), updatedAt: new Date(), ...entry };
        store.push(row);
        return row;
      });
      return Array.isArray(doc) ? created : created[0];
    },
    updateOne: async (filter, update) => {
      const row = store.find((entry) => matches(entry, filter));
      if (!row) return { matchedCount: 0 };
      Object.assign(row, (update && update.$set) || {});
      row.updatedAt = new Date();
      return { matchedCount: 1 };
    },
  };
};

test("admin eligibility CRUD: exception blocks, editing the same _id releases early, deactivation frees", async () => {
  const { createExceptionsController } = require("../controller/global/exceptions");
  const adminId = oid();
  const User = makeFakeModel([
    { _id: adminId, fullName: "مدير", email: "admin@test", role: "admin" },
    { _id: USER, fullName: "متقدم", email: "user@test", role: "applicant" },
  ]);
  const Prize = makeFakeModel([{ _id: PRIZE, title: "جائزة الجامعة للتفوق" }]);
  const Category = makeFakeModel([
    { _id: SECTOR, title: "العلوم (علوم اساسية وهندسية - علوم زراعية وبيطرية - علوم طبية)", type: PRIZE },
  ]);
  const Eligibility = makeEligibilityModel([]);
  const AuditLog = makeFakeModel([]);
  const controller = createExceptionsController({
    User,
    Prize,
    Category,
    Award: makeFakeModel([]),
    ApplicantEligibility: Eligibility,
    AuditLog,
    ApplicationNote: makeFakeModel([]),
    registry: [],
    scientificApplicationModels: [],
    sendNotification: async () => {},
    sendNoteEmail: async () => {},
  });
  const reqOf = (overrides = {}) => ({
    params: {},
    query: {},
    body: {},
    user: { _id: adminId, role: "admin" },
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
  const failNext = (err) => {
    throw err;
  };
  const checkNow = () =>
    checkApplicantEligibility(USER, {
      at: at("2027-06-01T12:00:00Z"),
      prizeId: PRIZE,
      sectorId: SECTOR,
      EligibilityModel: Eligibility,
    });

  const created = resOf();
  await controller.createEligibility(
    reqOf({
      body: {
        userId: USER,
        prizeId: PRIZE,
        sectorId: SECTOR,
        lastParticipationYear: 2025,
        nextEligibleYear: 2030,
        reason: "قرار لجنة",
      },
    }),
    created,
    failNext,
  );
  assert.equal(created.statusCode, 201, JSON.stringify(created.body));
  const docId = created.body.data._id;
  assert.equal(created.body.data.origin, "exception");

  const blocked = await checkNow();
  assert.equal(blocked.eligible, false);
  assert.equal(blocked.nextEligibleYear, 2030);

  // تعديل نفس المستند: تقديم سنة الإفراج لما فات يسمح فورًا، وبلا مستند جديد.
  const opened = resOf();
  await controller.updateEligibility(
    reqOf({
      params: { id: docId },
      body: { nextEligibleYear: 2026, reason: "تقديم الإفراج" },
    }),
    opened,
    failNext,
  );
  assert.equal(opened.statusCode, 200, JSON.stringify(opened.body));
  assert.equal(String(opened.body.data._id), String(docId), "same _id");
  assert.equal(Eligibility._store.length, 1, "edit created no new doc");

  const allowedEarly = await checkNow();
  assert.equal(allowedEarly.eligible, true);
  assert.equal(allowedEarly.reason, "LOCK_RELEASED");

  // تمديد سنة الإفراج على نفس المستند يمنع من جديد.
  const extended = resOf();
  await controller.updateEligibility(
    reqOf({
      params: { id: docId },
      body: { nextEligibleYear: 2035, reason: "تمديد" },
    }),
    extended,
    failNext,
  );
  assert.equal(extended.statusCode, 200, JSON.stringify(extended.body));
  assert.equal(String(extended.body.data._id), String(docId));
  assert.equal(Eligibility._store.length, 1);

  const blockedAgain = await checkNow();
  assert.equal(blockedAgain.eligible, false);
  assert.equal(blockedAgain.nextEligibleYear, 2035);

  // حذف ناعم على نفس المستند يحرر الثلاثية.
  const deleted = resOf();
  await controller.updateEligibility(
    reqOf({ params: { id: docId }, body: { active: false, reason: "إلغاء" } }),
    deleted,
    failNext,
  );
  assert.equal(deleted.statusCode, 200, JSON.stringify(deleted.body));
  assert.equal(Eligibility._store[0].active, false);
  assert.equal(Eligibility._store.length, 1, "soft delete keeps the doc");

  const freed = await checkNow();
  assert.equal(freed.eligible, true);
});
