process.env.JWT_SECRET ||= "test-secret";
process.env.PDF_PREWARM = "0";

/**
 * اختبارات تكامل على MongoDB حقيقي (MongoMemoryReplSet) — ليست بديلًا عن
 * اختبارات الوحدات، بل تثبت السلوك الذرّي تحت طلبات متوازية فعلية.
 *
 * التشغيل:
 *   npm i -D mongodb-memory-server   (مرة واحدة)
 *   npm run test:integration
 * (يُنزّل نسخة MongoDB محلية تلقائيًا أول تشغيل، ~545MB)
 */

const assert = require("node:assert/strict");
const { test, before, after } = require("node:test");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const mongoose = require("mongoose");

const run = promisify(execFile);

const {
  bookEligibilitySlot,
  checkApplicantEligibility,
  releaseEligibilitySlot,
  recordParticipation,
  upsertEligibilityFromSubmission,
} = require("../services/eligibilityService");
const ApplicantEligibility = require("../models/global/ApplicantEligibility");
const ApplicationParticipation = require("../models/global/ApplicationParticipation");

const APP_ID = "507f1f77bcf86cd799439011";
const JUDGES = [
  "507f1f77bcf86cd799439021",
  "507f1f77bcf86cd799439022",
  "507f1f77bcf86cd799439023",
];
const FOURTH = "507f1f77bcf86cd799439024";

let replSet = null;
let uri = null;
let Application = null;

const oid = () => new mongoose.Types.ObjectId();

const newUser = () => oid();

const at = (iso) => new Date(iso);

const PRIZE = "507f1f77bcf86cd799439051";
const SECTOR = "507f1f77bcf86cd799439052";
const SCOPE = { prizeId: PRIZE, sectorId: SECTOR };

const eligibilityFor = (userId, lastParticipationYear, overrides = {}, scope = SCOPE) => ({
  userId,
  prizeId: scope.prizeId,
  sectorId: scope.sectorId,
  lastParticipationYear,
  nextEligibleYear: lastParticipationYear + 5,
  lastParticipationYear: lastParticipationYear,
  nextEligibleYear: lastParticipationYear + 5,
  lastParticipationId: null,
  origin: "submission",
  active: true,
  bookedAt: null,
  bookingExpiresAt: null,
  ...overrides,
});

const participationFor = (userId, submissionYear, submittedAt, scope = SCOPE) => ({
  applicationId: oid(),
  userId,
  awardId: null,
  prizeId: scope.prizeId,
  sectorId: scope.sectorId,
  submissionYear,
  submittedAt: submittedAt || at(`${submissionYear}-05-01T09:00:00Z`),
  applicationStatus: "pending",
  source: "backfill",
});

before(async () => {
  // Replica Set حقيقي: يسمح باختبار التزامن كما في الإنتاج
  let MongoMemoryReplSet;
  try {
    ({ MongoMemoryReplSet } = require("mongodb-memory-server"));
  } catch (err) {
    throw new Error(
      "اختبار التكامل يحتاج mongodb-memory-server. شغّل: npm i -D mongodb-memory-server ثم npm run test:integration",
    );
  }
  replSet = await MongoMemoryReplSet.create({
    replSet: { count: 1, storageEngine: "wiredTiger" },
  });
  uri = replSet.getUri();
  await mongoose.connect(uri);
  await ApplicantEligibility.init();
  await ApplicationParticipation.init();
  Application = require("../models/encouraging/human/application");
  await Application.init();
});

after(async () => {
  await mongoose.disconnect();
  if (replSet) await replSet.stop();
});

test("replica set: a blocked applicant cannot win any of 6 parallel submissions on the same sub-award", async () => {
  const userId = newUser();
  const participation = await ApplicationParticipation.create(participationFor(userId, 2025));
  await ApplicantEligibility.create(
    eligibilityFor(userId, 2025, { lastParticipationId: participation._id }),
  );

  const year = 2026;
  const results = await Promise.all(
    Array.from({ length: 6 }, () =>
      bookEligibilitySlot(userId, { ...SCOPE, at: at(`${year}-06-01T09:00:00Z`) }),
    ),
  );
  assert.equal(results.filter((entry) => entry.booked).length, 0);

  const locks = await ApplicantEligibility.find({ userId }).lean();
  assert.equal(locks.length, 1, "no new booking doc is written for a blocked applicant");
  assert.equal(locks[0].bookedAt, null);
  const check = await checkApplicantEligibility(userId, {
    ...SCOPE,
    at: at(`${year}-06-01T09:00:00Z`),
  });
  assert.equal(check.eligible, false);
  assert.equal(check.nextEligibleYear, 2030);
});

test("replica set: parallel submissions in an allowed year all succeed, one lock mirror", async () => {
  const userId = newUser();
  const participation = await ApplicationParticipation.create(participationFor(userId, 2025));
  await ApplicantEligibility.create(
    eligibilityFor(userId, 2025, { lastParticipationId: participation._id }),
  );

  const year = 2030;
  const results = await Promise.all(
    Array.from({ length: 5 }, () =>
      bookEligibilitySlot(userId, { ...SCOPE, at: at(`${year}-02-10T09:00:00Z`) }),
    ),
  );
  assert.equal(results.filter((entry) => entry.booked).length, 5);

  const locks = await ApplicantEligibility.find({ userId }).lean();
  assert.equal(locks.length, 1);
  assert.equal(locks[0].lastParticipationYear, 2030);
  assert.equal(locks[0].nextEligibleYear, 2035);
});

test("replica set: 2030 submission blocks the same sub-award in 2031-2034 and allows 2035", async () => {
  const userId = newUser();
  const participation = await ApplicationParticipation.create(participationFor(userId, 2030));
  await ApplicantEligibility.create(
    eligibilityFor(userId, 2030, { lastParticipationId: participation._id }),
  );

  for (const year of [2031, 2032, 2033, 2034]) {
    const result = await bookEligibilitySlot(userId, {
      ...SCOPE,
      at: at(`${year}-03-01T09:00:00Z`),
    });
    assert.equal(result.booked, false, `${year} must be blocked`);
  }
  const allowed = await bookEligibilitySlot(userId, {
    ...SCOPE,
    at: at("2035-01-02T09:00:00Z"),
  });
  assert.equal(allowed.booked, true);

  // جائزة فرعية أخرى في سنة كان يمكن أن تُحجب بالقفل العام القديم تبقى مسموحة.
  const otherScope = { prizeId: PRIZE, sectorId: "507f1f77bcf86cd799439053" };
  const other = await bookEligibilitySlot(userId, {
    ...otherScope,
    at: at("2031-03-01T09:00:00Z"),
  });
  assert.equal(other.booked, true, "another sub-award is not blocked by this eligibility doc");
});

test("replica set: a second submission in the same year books only on another sub-award", async () => {
  const userId = newUser();
  const day = at("2030-04-01T09:00:00Z");
  const first = await bookEligibilitySlot(userId, { ...SCOPE, at: day });
  assert.equal(first.booked, true);
  const participation = await ApplicationParticipation.create(participationFor(userId, 2030, day));
  await upsertEligibilityFromSubmission({
    userId,
    submittedAt: day,
    participation,
  });

  const sameSubAward = await bookEligibilitySlot(userId, { ...SCOPE, at: day });
  assert.equal(sameSubAward.booked, false, "same sub-award in the same year is now blocked");

  const otherScope = { prizeId: PRIZE, sectorId: "507f1f77bcf86cd799439053" };
  const otherSubAward = await bookEligibilitySlot(userId, { ...otherScope, at: day });
  assert.equal(otherSubAward.booked, true);
});

test("replica set: a stale legacy booking (no participation) does not block a scoped check", async () => {
  const userId = newUser();
  await ApplicantEligibility.create(
    eligibilityFor(userId, 2025, {
      origin: "submission",
      lastParticipationId: null,
      bookedAt: at("2025-01-01T09:00:00Z"),
      bookingExpiresAt: at("2025-01-01T09:05:00Z"),
    }),
  );

  const eligibility = await checkApplicantEligibility(userId, {
    ...SCOPE,
    at: at("2026-02-01T09:00:00Z"),
  });
  assert.equal(eligibility.eligible, true, "a stale booking-only doc does not block");
  assert.equal(eligibility.lastParticipationYear, null);
  assert.equal(eligibility.reason, "BOOKING_EXPIRED");

  const booking = await bookEligibilitySlot(userId, {
    ...SCOPE,
    at: at("2026-02-01T09:00:00Z"),
  });
  assert.equal(booking.booked, true);
});

test("replica set: an expired booking backed by a real participation still blocks", async () => {
  const userId = newUser();
  const participation = await ApplicationParticipation.create(participationFor(userId, 2025));
  await ApplicantEligibility.create(
    eligibilityFor(userId, 2025, {
      origin: "submission",
      lastParticipationId: participation._id,
      bookedAt: at("2025-01-01T09:00:00Z"),
      bookingExpiresAt: at("2025-01-01T09:05:00Z"),
    }),
  );

  const eligibility = await checkApplicantEligibility(userId, {
    ...SCOPE,
    at: at("2026-02-01T09:00:00Z"),
  });
  assert.equal(eligibility.eligible, false);
  assert.equal(eligibility.nextEligibleYear, 2030);
});

test("replica set: releasing after a failure restores eligibility from participations", async () => {
  const userId = newUser();
  await bookEligibilitySlot(userId, { ...SCOPE, at: at("2026-03-01T09:00:00Z") });
  let eligibility = await checkApplicantEligibility(userId, {
    ...SCOPE,
    at: at("2026-03-01T09:00:00Z"),
  });
  assert.equal(eligibility.eligible, true, "no participation recorded yet");

  await releaseEligibilitySlot(userId, { ...SCOPE });
  eligibility = await checkApplicantEligibility(userId, {
    ...SCOPE,
    at: at("2027-03-01T09:00:00Z"),
  });
  assert.equal(eligibility.eligible, true, "no participation was recorded, so no block");

  const lock = await ApplicantEligibility.findOne({ userId }).lean();
  assert.equal(lock.active, false, "booking-only doc is deactivated on release");
  assert.equal(lock.bookedAt, null);
});

test("replica set: participation is idempotent per application", async () => {
  const applicationId = oid();
  const userId = newUser();
  const payload = {
    applicationId,
    userId,
    status: "pending",
    submittedAt: at("2025-07-01T09:00:00Z"),
  };
  await recordParticipation(payload);
  await recordParticipation(payload);
  const rows = await ApplicationParticipation.find({ applicationId }).lean();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].submissionYear, 2025);
});

test("backfill dry-run on seeded legacy data reports the right numbers", async () => {
  const suffix = Date.now();
  const Model = Application;

  const awarded2025User = oid();
  const noHistoryUser = oid();

  const docs = [
    {
      _id: oid(),
      applicantId: awarded2025User,
      awardId: oid(),
      status: "pending",
      referenceCode: `ENC-${suffix}-1`,
      statusHistory: [
        { from: "draft", to: "pending", changedBy: awarded2025User, changedAt: at("2025-03-04T10:00:00Z") },
      ],
    },
    {
      _id: oid(),
      applicantId: noHistoryUser,
      awardId: oid(),
      status: "under_review",
      referenceCode: `ENC-${suffix}-2`,
      statusHistory: [],
    },
    {
      _id: oid(),
      applicantId: oid(),
      awardId: oid(),
      status: "draft",
      referenceCode: null,
      statusHistory: [],
    },
  ];
  await Model.collection.insertMany(docs);

  const out = path.join(os.tmpdir(), `backfill-dryrun-${suffix}`);
  const { stdout } = await run(
    process.execPath,
    ["scripts/backfillApplicationParticipation.js", `--out=${out}`],
    {
      cwd: path.join(__dirname, ".."),
      env: { ...process.env, MONGO_URL: uri, NODE_ENV: "development" },
      timeout: 120000,
    },
  );
  // dotenv 17 يطبع سطر تلميح على stdout قبل JSON — نأخذ كائن التقرير وحده
  const lines = stdout.split(/\r?\n/);
  const startLine = lines.findIndex((line) => line === "{");
  assert.notEqual(startLine, -1, "the script prints its JSON summary");
  const summary = JSON.parse(lines.slice(startLine).join("\n"));
  assert.equal(summary.mode, "dry-run");

  const report = JSON.parse(fs.readFileSync(`${out}.json`, "utf8"));
  const rowOf2025 = report.records.find(
    (entry) => entry.applicationId === String(docs[0]._id),
  );
  assert.ok(rowOf2025, "the 2025 submission is recorded");
  assert.equal(rowOf2025.submissionYear, 2025);
  assert.ok(
    report.manualReview.some((entry) => entry.applicationId === String(docs[1]._id)),
    "an application without statusHistory goes to manual review",
  );
  assert.equal(
    report.records.some((entry) => entry.applicationId === String(docs[2]._id)),
    false,
    "drafts are never counted",
  );
  assert.equal(report.users[String(awarded2025User)].lastParticipationYear, 2025);

  fs.rmSync(`${out}.json`, { force: true });
  fs.rmSync(`${out}.csv`, { force: true });
});
