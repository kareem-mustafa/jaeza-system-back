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
} = require("../services/eligibilityService");
const ApplicantEligibility = require("../models/global/ApplicantEligibility");
const ApplicationParticipation = require("../models/global/ApplicationParticipation");
const {
  activateFourthArbitrator,
  mergeJudgeProgress,
} = require("../services/fourthArbitratorService");
const { FOURTH_ARBITRATOR_STATUS } = require("../config/arbitration");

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

const participationFor = (userId, submissionYear, submittedAt) => ({
  applicationId: oid(),
  userId,
  awardId: null,
  sectorId: null,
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

test("replica set: a blocked applicant cannot win any of 6 parallel submissions", async () => {
  const userId = newUser();
  await ApplicationParticipation.create(participationFor(userId, 2025));

  const year = 2026;
  const results = await Promise.all(
    Array.from({ length: 6 }, () => bookEligibilitySlot(userId, { at: at(`${year}-06-01T09:00:00Z`) })),
  );
  assert.equal(results.filter((entry) => entry.booked).length, 0);

  const lock = await ApplicantEligibility.findOne({ userId }).lean();
  assert.equal(lock, null, "no booking record is written for a blocked applicant");
  const check = await checkApplicantEligibility(userId, {
    at: at(`${year}-06-01T09:00:00Z`),
  });
  assert.equal(check.eligible, false);
  assert.equal(check.nextEligibleYear, 2030);
});

test("replica set: parallel submissions in an allowed year all succeed, one lock", async () => {
  const userId = newUser();
  await ApplicationParticipation.create(participationFor(userId, 2025));

  const year = 2030;
  const results = await Promise.all(
    Array.from({ length: 5 }, () => bookEligibilitySlot(userId, { at: at(`${year}-02-10T09:00:00Z`) })),
  );
  assert.equal(results.filter((entry) => entry.booked).length, 5);

  const locks = await ApplicantEligibility.find({ userId }).lean();
  assert.equal(locks.length, 1);
  assert.equal(locks[0].lastParticipationYear, 2030);
  assert.equal(locks[0].nextEligibleYear, 2035);
});

test("replica set: 2030 submission blocks 2031-2034 and allows 2035", async () => {
  const userId = newUser();
  await ApplicationParticipation.create(participationFor(userId, 2030));

  for (const year of [2031, 2032, 2033, 2034]) {
    const result = await bookEligibilitySlot(userId, { at: at(`${year}-03-01T09:00:00Z`) });
    assert.equal(result.booked, false, `${year} must be blocked`);
  }
  const allowed = await bookEligibilitySlot(userId, { at: at("2035-01-02T09:00:00Z") });
  assert.equal(allowed.booked, true);
});

test("replica set: a second submission in the same allowed year is booked", async () => {
  const userId = newUser();
  const day = at("2030-04-01T09:00:00Z");
  const first = await bookEligibilitySlot(userId, { at: day });
  assert.equal(first.booked, true);
  await recordParticipation({
    applicationId: oid(),
    userId,
    status: "pending",
    submittedAt: day,
  });
  const second = await bookEligibilitySlot(userId, { at: day });
  assert.equal(second.booked, true);
});

test("replica set: a stale booking (no participation) is released on the next check", async () => {
  const userId = newUser();
  await ApplicantEligibility.create({
    userId,
    lastParticipationYear: 2025,
    nextEligibleYear: 2030,
    bookedAt: at("2025-01-01T09:00:00Z"),
    bookingExpiresAt: at("2025-01-01T09:05:00Z"),
  });

  const eligibility = await checkApplicantEligibility(userId, {
    at: at("2026-02-01T09:00:00Z"),
  });
  assert.equal(eligibility.eligible, true, "a booking without a participation must not block");
  assert.equal(eligibility.lastParticipationYear, null);

  const lock = await ApplicantEligibility.findOne({ userId }).lean();
  assert.equal(lock.lastParticipationYear, null);
  assert.equal(lock.nextEligibleYear, null);
  assert.equal(lock.bookingExpiresAt, null);

  const booking = await bookEligibilitySlot(userId, { at: at("2026-02-01T09:00:00Z") });
  assert.equal(booking.booked, true);
});

test("replica set: an expired booking backed by a real participation still blocks", async () => {
  const userId = newUser();
  await ApplicationParticipation.create(participationFor(userId, 2025));
  await ApplicantEligibility.create({
    userId,
    lastParticipationYear: 2025,
    nextEligibleYear: 2030,
    bookedAt: at("2025-01-01T09:00:00Z"),
    bookingExpiresAt: at("2025-01-01T09:05:00Z"),
  });

  const eligibility = await checkApplicantEligibility(userId, {
    at: at("2026-02-01T09:00:00Z"),
  });
  assert.equal(eligibility.eligible, false);
  assert.equal(eligibility.nextEligibleYear, 2030);
});

test("replica set: releasing after a failure restores eligibility from participations", async () => {
  const userId = newUser();
  await bookEligibilitySlot(userId, { at: at("2026-03-01T09:00:00Z") });
  let eligibility = await checkApplicantEligibility(userId, {
    at: at("2026-03-01T09:00:00Z"),
  });
  assert.equal(eligibility.eligible, true, "same-year repeat");

  await releaseEligibilitySlot(userId);
  eligibility = await checkApplicantEligibility(userId, {
    at: at("2027-03-01T09:00:00Z"),
  });
  assert.equal(eligibility.eligible, true, "no participation was recorded, so no block");

  const lock = await ApplicantEligibility.findOne({ userId }).lean();
  assert.equal(lock.lastParticipationYear, null);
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

test("replica set: only one of 8 parallel fourth-arbitrator activations wins", async () => {
  const applicationId = oid();
  await Application.collection.insertOne({
    _id: applicationId,
    applicantId: oid(),
    awardId: oid(),
    status: "under_review",
    judgmentIds: JUDGES.map((id) => new mongoose.Types.ObjectId(id)),
    judgeProgress: JUDGES.map((id) => ({
      judgeId: new mongoose.Types.ObjectId(id),
      slot: "primary",
      status: "finished",
      startedAt: new Date(),
      finishedAt: new Date(),
    })),
    fourthArbitrator: {
      judgeId: null,
      status: FOURTH_ARBITRATOR_STATUS.DISABLED,
      assignedAt: null,
      activatedAt: null,
      activatedBy: null,
      reason: null,
    },
    fourthArbitratorEligible: true,
    fourthArbitratorEligibleAt: new Date(),
  });

  const results = await Promise.all(
    Array.from({ length: 8 }, () =>
      activateFourthArbitrator(Application, {
        applicationId,
        judgeId: FOURTH,
        actorId: String(oid()),
      }),
    ),
  );
  assert.equal(results.filter(Boolean).length, 1, "exactly one activation succeeds");

  const doc = await Application.findById(applicationId).lean();
  assert.equal(doc.fourthArbitrator.status, FOURTH_ARBITRATOR_STATUS.ACTIVE);
  assert.equal(String(doc.fourthArbitrator.judgeId), FOURTH);
  assert.equal(
    doc.judgmentIds.filter((id) => String(id) === FOURTH).length,
    1,
    "the fourth is added once",
  );
  assert.equal(
    doc.judgeProgress.filter((entry) => entry.slot === "fourth").length,
    1,
    "one fourth progress row",
  );
});

test("replica set: assigning primaries after activation neither drops nor resets the fourth", async () => {
  const applicationId = oid();
  const replacement = String(oid());
  await Application.collection.insertOne({
    _id: applicationId,
    applicantId: oid(),
    awardId: oid(),
    status: "under_review",
    judgmentIds: [...JUDGES, FOURTH].map((id) => new mongoose.Types.ObjectId(id)),
    judgeProgress: [
      ...JUDGES.map((id) => ({
        judgeId: new mongoose.Types.ObjectId(id),
        slot: "primary",
        status: "finished",
        startedAt: new Date(),
        finishedAt: new Date(),
      })),
      {
        judgeId: new mongoose.Types.ObjectId(FOURTH),
        slot: "fourth",
        status: "finished",
        startedAt: new Date(),
        finishedAt: new Date(),
      },
    ],
    fourthArbitrator: {
      judgeId: new mongoose.Types.ObjectId(FOURTH),
      status: FOURTH_ARBITRATOR_STATUS.ACTIVE,
      assignedAt: new Date(),
      activatedAt: new Date(),
      activatedBy: null,
      reason: null,
    },
    fourthArbitratorEligible: true,
  });

  const doc = await Application.findById(applicationId);
  // محاكاة تعيين محكّمين أساسيين جدد من الكنترولر
  doc.judgmentIds = [JUDGES[0], JUDGES[1], replacement].map(
    (id) => new mongoose.Types.ObjectId(id),
  );
  // نفس الدالة التي يستخدمها الكنترولر في تعيين المحكّمين
  mergeJudgeProgress(doc, doc.judgmentIds, (judgeId) => ({
    judgeId,
    slot: "primary",
    status: "not_started",
    startedAt: null,
    finishedAt: null,
  }));
  await doc.save();

  const saved = await Application.findById(applicationId).lean();
  assert.equal(saved.fourthArbitrator.status, FOURTH_ARBITRATOR_STATUS.ACTIVE);
  assert.equal(saved.fourthArbitrator.activatedAt instanceof Date, true);
  assert.ok(
    saved.judgmentIds.some((id) => String(id) === FOURTH),
    "the fourth stays assigned",
  );
  const fourthProgress = saved.judgeProgress.find((entry) => entry.slot === "fourth");
  assert.ok(fourthProgress, "the fourth keeps a progress row");
  assert.equal(fourthProgress.status, "finished", "progress is not reset to not_started");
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
