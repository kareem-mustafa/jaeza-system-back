process.env.JWT_SECRET ||= "test-secret";
process.env.PDF_PREWARM = "0";

/**
 * قبول قاعدة الجائزة الفرعية (prize + sector):
 * التقديم في سنة Y يغلق الجائزة الفرعية نفسها حتى Y+4 ويعيد فتحها في Y+5،
 * ونسخة السنة التي قُدِّم لها مغلقة للأبد، وغيرها من الجوائز الفرعية مفتوحة.
 * الإعداد: متقدّم قدّم على (التفوق - العلوم) لنسخة 2026 في عام 2026.
 */

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");

const {
  checkApplicantEligibility,
  bookEligibilitySlot,
  findSubAwardApplication,
  recordParticipation,
} = require("../services/eligibilityService");
const { makeEligibilityGate, makeEligibilityHandler } = require("../middleware/eligibilityGate");

const USER = "user-1";

const PRIZE_SUP = "prize-superiority";
const PRIZE_ENC = "prize-encouraging";
const PRIZE_APP = "prize-appreciation";
const PRIZE_SCI = "prize-scientific";
const SEC_GEN = "sector-general";
const SEC_HUM = "sector-human";

const TITLE_SUP = "جائزة الجامعة للتفوق";
const TITLE_ENC = "جائزة الجامعة التشجيعية";
const TITLE_APP = "جائزة الجامعة التقديرية";
const TITLE_GEN = "العلوم (علوم اساسية وهندسية - علوم زراعية وبيطرية - علوم طبية)";
const TITLE_HUM = "العلوم الإنسانية والتربوية والتجارية";

const SUP_GEN_2026 = "507f1f77bcf86cd7994390a1";
const SUP_GEN_2030 = "507f1f77bcf86cd7994390a2";
const SUP_GEN_2031 = "507f1f77bcf86cd7994390a3";
const SUP_HUM_2026 = "507f1f77bcf86cd7994390b1";
const ENC_GEN_2026 = "507f1f77bcf86cd7994390c1";
const APP_HUM_2026 = "507f1f77bcf86cd7994390d1";
const SCI_2026 = "507f1f77bcf86cd7994390e1";

const seededRows = () => [
  {
    applicationId: "app-sup-gen-2026",
    userId: USER,
    awardId: SUP_GEN_2026,
    prizeId: PRIZE_SUP,
    sectorId: SEC_GEN,
    submissionYear: 2026,
    submittedAt: new Date("2026-03-01T09:00:00Z"),
    applicationStatus: "pending",
  },
];

const matches = (row, filter) =>
  Object.entries(filter).every(([key, value]) => {
    if (value && typeof value === "object" && "$ne" in value) {
      return String(row[key] ?? "") !== String(value.$ne ?? "");
    }
    return String(row[key] ?? "") === String(value ?? "");
  });

const makeParticipationModel = (rows) => ({
  findOne(filter = {}) {
    const found = rows
      .filter((row) => matches(row, filter))
      .sort(
        (a, b) =>
          b.submissionYear - a.submissionYear ||
          new Date(b.submittedAt) - new Date(a.submittedAt),
      );
    const query = { sort: () => query, lean: async () => found[0] ?? null };
    return query;
  },
});

const makeAwardModel = () => {
  const awards = new Map(
    [
      { _id: SUP_GEN_2026, type: PRIZE_SUP, category: SEC_GEN, prizeTitle: TITLE_SUP, sectorTitle: TITLE_GEN },
      { _id: SUP_GEN_2030, type: PRIZE_SUP, category: SEC_GEN, prizeTitle: TITLE_SUP, sectorTitle: TITLE_GEN },
      { _id: SUP_GEN_2031, type: PRIZE_SUP, category: SEC_GEN, prizeTitle: TITLE_SUP, sectorTitle: TITLE_GEN },
      { _id: SUP_HUM_2026, type: PRIZE_SUP, category: SEC_HUM, prizeTitle: TITLE_SUP, sectorTitle: TITLE_HUM },
      { _id: ENC_GEN_2026, type: PRIZE_ENC, category: SEC_GEN, prizeTitle: TITLE_ENC, sectorTitle: TITLE_GEN },
      { _id: APP_HUM_2026, type: PRIZE_APP, category: SEC_HUM, prizeTitle: TITLE_APP, sectorTitle: TITLE_HUM },
      { _id: SCI_2026, type: PRIZE_SCI, category: null, prizeTitle: "جائزة مساهمة تكليف النشر العلمى", sectorTitle: null },
    ].map((award) => [award._id, award]),
  );
  return {
    findById(id) {
      const award = awards.get(String(id)) || null;
      const query = { select: () => query, lean: async () => award };
      return query;
    },
  };
};

const eligibilityDocForParticipation = (row) => ({
  _id: `elig-${row.applicationId}`,
  userId: row.userId,
  prizeId: row.prizeId,
  sectorId: row.sectorId,
  lastParticipationYear: row.submissionYear,
  nextEligibleYear: row.submissionYear + 5,
  lastParticipationYear: row.submissionYear,
  nextEligibleYear: row.submissionYear + 5,
  lastParticipationId: `part-${row.applicationId}`,
  origin: "submission",
  active: true,
  bookedAt: null,
  bookingExpiresAt: null,
});

const makeEligibilityModel = (store) => {
  let seq = 0;
  const findMatching = (filter = {}) => {
    const found = store
      .filter((row) => matches(row, filter))
      .sort((a, b) => (b.nextEligibleYear || 0) - (a.nextEligibleYear || 0));
    return found[0] || null;
  };
  const queryOf = (produce) => {
    const query = { sort: () => query, lean: async () => produce() };
    return query;
  };
  return {
    _store: store,
    findOne: (filter = {}) => queryOf(() => findMatching(filter)),
    findById: (id) => queryOf(() => store.find((row) => String(row._id) === String(id)) || null),
    findOneAndUpdate: async (filter, update, options = {}) => {
      const existing = findMatching(filter);
      if (existing) {
        Object.assign(existing, update.$set || {});
        return existing;
      }
      if (!options.upsert) return null;
      seq += 1;
      const created = {
        _id: `elig-new-${seq}`,
        ...(update.$setOnInsert || {}),
        ...filter,
        ...(update.$set || {}),
      };
      store.push(created);
      return created;
    },
    updateOne: async (filter, update) => {
      const existing = findMatching(filter);
      if (!existing) return { matchedCount: 0 };
      Object.assign(existing, (update && update.$set) || {});
      return { matchedCount: 1 };
    },
  };
};

const setup = (rows = seededRows()) => {
  const ParticipationModel = makeParticipationModel(rows);
  const AwardModel = makeAwardModel();
  // القرار الآن من مستند الأهلية؛ سجل المشاركة يبقى لفحص تكرار النسخة نفسها فقط.
  const eligibilityStore = rows.map(eligibilityDocForParticipation);
  const EligibilityModel = makeEligibilityModel(eligibilityStore);
  const ctx = {
    rows,
    eligibilityStore,
    EligibilityModel,
    ParticipationModel,
    AwardModel,
    now: new Date("2026-06-01T09:00:00Z"),
    check: (userId, opts = {}) =>
      checkApplicantEligibility(userId, { ...opts, EligibilityModel, AwardModel }),
  };
  return ctx;
};

const makeGate = (ctx) => {
  let booked = 0;
  const gate = makeEligibilityGate({
    checkEligibility: (userId, opts = {}) => ctx.check(userId, { ...opts, at: ctx.now }),
    findSubAward: (userId, opts = {}) =>
      findSubAwardApplication(userId, { ...opts, ParticipationModel: ctx.ParticipationModel }),
    bookSlot: async () => {
      booked += 1;
      return { booked: true };
    },
    releaseSlot: async () => {},
  });
  return { gate, bookedCount: () => booked };
};

const reqOf = (awardId, status = "pending") => ({
  method: "POST",
  user: { _id: USER, role: "applicant" },
  body: { awardId, status },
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
  on() {},
});

const runGate = async (gate, req) => {
  const res = resOf();
  let nextCalled = false;
  await gate(req, res, () => {
    nextCalled = true;
  });
  return { res, nextCalled };
};

test("acceptance 1: 2026 Superiority/General again -> blocked, nextEligibleYear 2031", async () => {
  const ctx = setup();
  const service = await ctx.check(USER, { awardId: SUP_GEN_2026, at: ctx.now });
  assert.equal(service.eligible, false);
  assert.equal(service.nextEligibleYear, 2031);
  assert.equal(service.lastParticipationYear, 2026);
  assert.equal(service.prizeTitle, TITLE_SUP);
  assert.equal(service.sectorTitle, TITLE_GEN);

  const { gate, bookedCount } = makeGate(ctx);
  const { res, nextCalled } = await runGate(gate, reqOf(SUP_GEN_2026));
  assert.equal(nextCalled, false);
  assert.equal(res.statusCode, 403);
  assert.equal(res.body.nextEligibleYear, 2031);
  assert.equal(res.body.lastParticipationYear, 2026);
  assert.equal(res.body.code, "SUB_AWARD_ALREADY_APPLIED", "same 2026 edition");
  assert.equal(bookedCount(), 0);
});

test("acceptance 2: 2026 Superiority/Human -> allowed", async () => {
  const ctx = setup();
  const service = await ctx.check(USER, { awardId: SUP_HUM_2026, at: ctx.now });
  assert.equal(service.eligible, true);
  assert.equal(service.lastParticipationYear, null);

  const { gate } = makeGate(ctx);
  const { res, nextCalled } = await runGate(gate, reqOf(SUP_HUM_2026));
  assert.equal(nextCalled, true);
  assert.equal(res.body, null);
});

test("acceptance 3: 2026 Encouraging/General -> allowed", async () => {
  const ctx = setup();
  const service = await ctx.check(USER, { awardId: ENC_GEN_2026, at: ctx.now });
  assert.equal(service.eligible, true);
  assert.equal(service.lastParticipationYear, null);

  const { gate } = makeGate(ctx);
  const { nextCalled } = await runGate(gate, reqOf(ENC_GEN_2026));
  assert.equal(nextCalled, true);
});

test("acceptance 4: 2026 Appreciation/Human -> allowed", async () => {
  const ctx = setup();
  const service = await ctx.check(USER, { awardId: APP_HUM_2026, at: ctx.now });
  assert.equal(service.eligible, true);
  assert.equal(service.lastParticipationYear, null);

  const { gate } = makeGate(ctx);
  const { nextCalled } = await runGate(gate, reqOf(APP_HUM_2026));
  assert.equal(nextCalled, true);
});

test("acceptance 5: 2026 Scientific Publishing any number -> allowed, no gate on its routes", async () => {
  const ctx = setup();
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const service = await ctx.check(USER, { awardId: SCI_2026, at: ctx.now });
    assert.equal(service.eligible, true, `scientific attempt ${attempt + 1} stays allowed`);
  }

  const routeSource = fs.readFileSync(
    path.join(__dirname, "..", "routes", "scientificPublishing", "application.js"),
    "utf8",
  );
  assert.equal(routeSource.includes("eligibilityGate"), false);
  assert.equal(routeSource.includes("eligibilityService"), false);
  assert.equal(routeSource.includes("makeEligibilityGate"), false);
});

test("acceptance 6: 2030 Superiority/General -> blocked, nextEligibleYear 2031, scoped wording", async () => {
  const ctx = setup();
  ctx.now = new Date("2030-06-01T09:00:00Z");

  const service = await ctx.check(USER, { awardId: SUP_GEN_2030, at: ctx.now });
  assert.equal(service.eligible, false);
  assert.equal(service.nextEligibleYear, 2031);
  assert.equal(service.lastParticipationYear, 2026);

  const { gate, bookedCount } = makeGate(ctx);
  const { res, nextCalled } = await runGate(gate, reqOf(SUP_GEN_2030));
  assert.equal(nextCalled, false);
  assert.equal(res.statusCode, 403);
  assert.equal(res.body.code, "APPLICANT_PARTICIPATION_RESTRICTED");
  assert.equal(res.body.nextEligibleYear, 2031);
  assert.equal(res.body.lastParticipationYear, 2026);
  assert.ok(res.body.blockedUntil, "blockedUntil is kept");
  assert.match(res.body.message, new RegExp(TITLE_SUP));
  assert.match(res.body.message, new RegExp(TITLE_GEN));
  assert.match(res.body.message, /2031/);
  assert.match(res.body.message, /فقط/, "restriction applies to this sub-award only");
  assert.doesNotMatch(res.body.message, /جوائز الجامعة الثلاث/);
  assert.equal(bookedCount(), 0);
});

test("acceptance 7: 2031 Superiority/General 2031 edition -> allowed", async () => {
  const ctx = setup();
  ctx.now = new Date("2031-06-01T09:00:00Z");

  const service = await ctx.check(USER, { awardId: SUP_GEN_2031, at: ctx.now });
  assert.equal(service.eligible, true);
  assert.equal(service.nextEligibleYear, 2031);

  const { gate } = makeGate(ctx);
  const { nextCalled } = await runGate(gate, reqOf(SUP_GEN_2031));
  assert.equal(nextCalled, true);
});

test("acceptance 8: 2031 Superiority/General 2026 edition -> blocked, that edition is closed", async () => {
  const ctx = setup();
  ctx.now = new Date("2031-06-01T09:00:00Z");

  // الوقت نفسه أُعيد فتح الجائزة الفرعية، لكن النسخة القديمة لا تُفتح أبدًا.
  const service = await ctx.check(USER, { awardId: SUP_GEN_2026, at: ctx.now });
  assert.equal(service.eligible, true, "five-year window has reopened");
  const duplicate = await findSubAwardApplication(USER, {
    awardId: SUP_GEN_2026,
    ParticipationModel: ctx.ParticipationModel,
  });
  assert.ok(duplicate, "same edition was already applied for");

  const { gate } = makeGate(ctx);
  const { res, nextCalled } = await runGate(gate, reqOf(SUP_GEN_2026));
  assert.equal(nextCalled, false);
  assert.equal(res.statusCode, 403);
  assert.equal(res.body.code, "SUB_AWARD_ALREADY_APPLIED");
});

test("acceptance 9: a draft on Superiority/General blocks nothing until submitted", async () => {
  const ctx = setup([]);

  const recorded = await recordParticipation({
    applicationId: "app-draft-sup-gen",
    userId: USER,
    awardId: SUP_GEN_2026,
    status: "draft",
    submittedAt: ctx.now,
  });
  assert.equal(recorded, null, "a draft is never recorded as participation");
  assert.equal(ctx.rows.length, 0);

  const beforeSubmit = await ctx.check(USER, { awardId: SUP_GEN_2026, at: ctx.now });
  assert.equal(beforeSubmit.eligible, true);

  const { gate, bookedCount } = makeGate(ctx);
  const draftRun = await runGate(gate, reqOf(SUP_GEN_2026, "draft"));
  assert.equal(draftRun.nextCalled, true);
  assert.equal(bookedCount(), 0, "saving a draft books nothing");

  // عند الإرسال فقط تُسجَّل المشاركة ويُكتب مستند الأهلية ويبدأ القيد.
  const submittedRow = {
    applicationId: "app-draft-sup-gen",
    userId: USER,
    awardId: SUP_GEN_2026,
    prizeId: PRIZE_SUP,
    sectorId: SEC_GEN,
    submissionYear: 2026,
    submittedAt: ctx.now,
    applicationStatus: "pending",
  };
  ctx.rows.push(submittedRow);
  ctx.eligibilityStore.push(eligibilityDocForParticipation(submittedRow));
  const afterSubmit = await ctx.check(USER, { awardId: SUP_GEN_2026, at: ctx.now });
  assert.equal(afterSubmit.eligible, false);
  assert.equal(afterSubmit.nextEligibleYear, 2031);

  const submitRun = await runGate(gate, reqOf(SUP_GEN_2030, "pending"));
  assert.equal(submitRun.nextCalled, false);
  assert.equal(bookedCount(), 0);
});

test("booking: another sub-award in the same year books, the same sub-award does not", async () => {
  const ctx = setup();

  const other = await bookEligibilitySlot(USER, {
    awardId: SUP_HUM_2026,
    at: ctx.now,
    AwardModel: ctx.AwardModel,
    EligibilityModel: ctx.EligibilityModel,
  });
  assert.equal(other.booked, true);
  assert.equal(ctx.eligibilityStore.length, 2, "booking created the other sub-award doc");

  const same = await bookEligibilitySlot(USER, {
    awardId: SUP_GEN_2026,
    at: ctx.now,
    AwardModel: ctx.AwardModel,
    EligibilityModel: ctx.EligibilityModel,
  });
  assert.equal(same.booked, false);
  assert.equal(same.nextEligibleYear, 2031);
});

test("endpoint: scoped check through the read handler (allowed other sub-award, blocked same)", async () => {
  const ctx = setup();
  ctx.now = new Date("2030-06-01T09:00:00Z");
  const handler = makeEligibilityHandler({
    checkEligibility: (userId, opts = {}) => ctx.check(userId, { ...opts, at: ctx.now }),
    findSubAward: (userId, opts = {}) =>
      findSubAwardApplication(userId, { ...opts, ParticipationModel: ctx.ParticipationModel }),
  });

  const allowedRes = resOf();
  await handler(
    { user: { _id: USER, role: "applicant" }, query: { awardId: SUP_HUM_2026 } },
    allowedRes,
    () => assert.fail("next must not be called"),
  );
  assert.equal(allowedRes.statusCode, 200);
  assert.equal(allowedRes.body.canApply, true);
  assert.equal(allowedRes.body.code, "OK");

  const blockedRes = resOf();
  await handler(
    { user: { _id: USER, role: "applicant" }, query: { awardId: SUP_GEN_2030 } },
    blockedRes,
    () => assert.fail("next must not be called"),
  );
  assert.equal(blockedRes.statusCode, 200);
  assert.equal(blockedRes.body.canApply, false);
  assert.equal(blockedRes.body.code, "APPLICANT_PARTICIPATION_RESTRICTED");
  assert.equal(blockedRes.body.nextEligibleYear, 2031);
  assert.match(blockedRes.body.message, new RegExp(TITLE_SUP));
  assert.match(blockedRes.body.message, new RegExp(TITLE_GEN));
});
