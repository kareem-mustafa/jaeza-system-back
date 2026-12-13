process.env.JWT_SECRET ||= "test-secret";
process.env.PDF_PREWARM = "0";

/**
 * التعديلات الاستثنائية — قبول 1–11.
 * تُختبر الوحدات بنماذج وهمية في الذاكرة (نفس أسلوب اختبارات الأهلية)،
 * وحارس الأدوار يُختبر عبر راوتر Express حقيقي بتوكنات موقعة.
 */
const assert = require("node:assert/strict");
const { test } = require("node:test");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");

const oid = () => new mongoose.Types.ObjectId().toString();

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

const makeFakeModel = (initialRows = [], extra = {}) => {
  const store = initialRows.map((row) => ({ ...row }));
  const queryOf = (produce) => ({
    lean: async () => produce(),
    sort: () => ({ lean: async () => produce() }),
  });
  const model = {
    _store: store,
    find: (filter = {}) => queryOf(() => store.filter((row) => matches(row, filter))),
    findOne: (filter = {}) => queryOf(() => store.find((row) => matches(row, filter)) || null),
    findById: (id) => queryOf(() => store.find((row) => String(row._id) === String(id)) || null),
    create: async (doc) => {
      const docs = Array.isArray(doc) ? doc : [doc];
      const created = docs.map((entry) => {
        const row = {
          _id: entry._id || oid(),
          createdAt: new Date(),
          updatedAt: new Date(),
          ...entry,
        };
        store.push(row);
        return row;
      });
      return Array.isArray(doc) ? created : created[0];
    },
    updateOne: async (filter, update) => {
      const row = store.find((entry) => matches(entry, filter));
      if (!row) return { matchedCount: 0, modifiedCount: 0 };
      Object.assign(row, (update && update.$set) || {});
      row.updatedAt = new Date();
      return { matchedCount: 1, modifiedCount: 1 };
    },
    countDocuments: async (filter = {}) => store.filter((row) => matches(row, filter)).length,
    ...extra,
  };
  return model;
};

const reqOf = (overrides = {}) => ({
  params: {},
  query: {},
  body: {},
  user: null,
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

const nextFail = (err) => {
  throw err;
};

// ── نموذج أهلية وهمي لاختبارات الأهلية ──
const lockModelWith = (locks) => {
  const store = locks;
  return {
    _store: store,
    findOne: (filter) => ({
      sort: () => ({
        lean: async () => store.find((row) => matches(row, filter)) || null,
      }),
      lean: async () => store.find((row) => matches(row, filter)) || null,
    }),
  };
};
const eligibilityRow = (overrides = {}) => ({
  _id: oid(),
  userId: null,
  prizeId: null,
  sectorId: null,
  startYear: 2025,
  releaseYear: 2030,
  openedEarlyFrom: null,
  origin: "exception",
  active: true,
  ...overrides,
});

const noParticipation = {
  findOne: () => ({ sort: () => ({ lean: async () => null }) }),
};

// ── 1+2+3: القفل يغلب الحساب على نطاقه فقط، والفتح المبكر، والحذف ──
test("exceptions: an active lock blocks its own sub-award until releaseYear only", async () => {
  const { checkApplicantEligibility } = require("../services/eligibilityService");
  const applicant = oid();
  const prize = oid();
  const sector = oid();
  const otherPrize = oid();
  const otherSector = oid();
  const EligibilityModel = lockModelWith([
    eligibilityRow({ userId: applicant, prizeId: prize, sectorId: sector }),
  ]);

  const blocked = await checkApplicantEligibility(applicant, {
    at: new Date("2027-06-01T12:00:00Z"),
    prizeId: prize,
    sectorId: sector,
    ParticipationModel: noParticipation,
    EligibilityModel,
  });
  assert.equal(blocked.eligible, false);
  assert.equal(blocked.nextEligibleYear, 2030);
  assert.equal(blocked.currentYear, 2027);
  assert.equal(blocked.reason, "LOCK_ACTIVE");

  const otherPrizeResult = await checkApplicantEligibility(applicant, {
    at: new Date("2027-06-01T12:00:00Z"),
    prizeId: otherPrize,
    sectorId: sector,
    ParticipationModel: noParticipation,
    EligibilityModel,
  });
  assert.equal(otherPrizeResult.eligible, true, "lock must not block another prize");

  const otherSectorResult = await checkApplicantEligibility(applicant, {
    at: new Date("2027-06-01T12:00:00Z"),
    prizeId: prize,
    sectorId: otherSector,
    ParticipationModel: noParticipation,
    EligibilityModel,
  });
  assert.equal(otherSectorResult.eligible, true, "lock must not block another sector");
});

test("exceptions: openedEarlyFrom in the past allows while the lock row still exists", async () => {
  const { checkApplicantEligibility } = require("../services/eligibilityService");
  const applicant = oid();
  const prize = oid();
  const sector = oid();
  const EligibilityModel = lockModelWith([
    eligibilityRow({
      userId: applicant,
      prizeId: prize,
      sectorId: sector,
      openedEarlyFrom: new Date("2026-01-01T00:00:00Z"),
    }),
  ]);
  const result = await checkApplicantEligibility(applicant, {
    at: new Date("2027-06-01T12:00:00Z"),
    prizeId: prize,
    sectorId: sector,
    ParticipationModel: noParticipation,
    EligibilityModel,
  });
  assert.equal(result.eligible, true);
  assert.equal(result.reason, "LOCK_OPENED_EARLY");
  assert.equal(EligibilityModel._store.length, 1, "eligibility row still exists");
  assert.equal(EligibilityModel._store[0].active, true);
});

test("exceptions: deleting the lock frees the sub-award on the next eligibility call", async () => {
  const { checkApplicantEligibility } = require("../services/eligibilityService");
  const applicant = oid();
  const prize = oid();
  const sector = oid();
  const EligibilityModel = lockModelWith([
    eligibilityRow({
      userId: applicant,
      prizeId: prize,
      sectorId: sector,
      releaseYear: 2035,
      active: false,
    }),
  ]);
  const result = await checkApplicantEligibility(applicant, {
    at: new Date("2027-06-01T12:00:00Z"),
    prizeId: prize,
    sectorId: sector,
    ParticipationModel: noParticipation,
    EligibilityModel,
  });
  assert.equal(result.eligible, true);
});

test("exceptions: scientific publishing is never blocked by an exception lock", async () => {
  const { checkApplicantEligibility, SCIENTIFIC_PUBLISHING_TITLE } = require("../services/eligibilityService");
  const applicant = oid();
  const prize = oid();
  const sector = oid();
  const EligibilityModel = lockModelWith([
    eligibilityRow({
      userId: applicant,
      prizeId: prize,
      sectorId: sector,
      releaseYear: 2035,
    }),
  ]);
  const result = await checkApplicantEligibility(applicant, {
    at: new Date("2027-06-01T12:00:00Z"),
    prizeId: prize,
    sectorId: sector,
    prizeTitle: SCIENTIFIC_PUBLISHING_TITLE,
    ParticipationModel: noParticipation,
    EligibilityModel,
  });
  assert.equal(result.eligible, true);
});

// ── بيئة متحكم وهمية مشتركة ──
const buildEnv = () => {
  const adminId = oid();
  const supervisorId = oid();
  const applicantId = oid();
  const judgeId = oid();
  const prize1 = oid();
  const prize2 = oid();
  const scientificPrize = oid();
  const sector1 = oid();
  const sector2 = oid();
  const awardId = oid();
  const applicationId = oid();
  const evaluationId = oid();

  const User = makeFakeModel([
    { _id: adminId, fullName: "مدير النظام", email: "admin@svu.edu.eg", role: "admin" },
    { _id: supervisorId, fullName: "رئيس اللجنة", email: "sup@svu.edu.eg", role: "supervisor" },
    { _id: applicantId, fullName: "متقدم اختبار", email: "app@svu.edu.eg", role: "applicant" },
    { _id: judgeId, fullName: "محكم اختبار", email: "judge@svu.edu.eg", role: "judge" },
  ]);
  const Prize = makeFakeModel([
    { _id: prize1, title: "جائزة الجامعة التقديرية" },
    { _id: prize2, title: "جائزة الجامعة التشجيعية" },
    { _id: scientificPrize, title: "جائزة مساهمة تكليف النشر العلمى" },
  ]);
  const Category = makeFakeModel([
    { _id: sector1, title: "العلوم والبحث العلمى التطبيقى", type: prize1 },
    { _id: sector2, title: "العلوم الإنسانية والتربوية والتجارية", type: prize2 },
  ]);
  const Award = makeFakeModel([{ _id: awardId, type: prize1, category: sector1 }]);
  const ApplicantEligibility = makeFakeModel([]);
  const AuditLog = makeFakeModel([]);
  const ApplicationNote = makeFakeModel([]);

  const RealEvaluation = require("../models/appreciation/general/evaluation");
  const evaluationDoc = {
    _id: evaluationId,
    awardId,
    applicantId,
    judgeId,
    application: applicationId,
    statusOfJudgment: "قيد المراجعة",
    lockedByJudgeAt: new Date(),
    evaluation: {
      scipScore: { total: 10, hindexScore: 10, citationsScore: 0 },
      scientificActivity: {
        total: 0,
        awardsGrantsPatents: 0,
        scientificBodyMembership: 0,
        conferenceParticipation: 0,
        thesisSupervision: 0,
        publishedWorks: 0,
        reviewActivities: 0,
        fundedResearch: 0,
      },
      communityActivity: { total: 0, communityActivitySub: 0, administrativePositions: 0 },
      finalScore: 10,
      notes: {},
    },
  };
  const Evaluation = makeFakeModel([evaluationDoc], { schema: RealEvaluation.schema });
  const Application = makeFakeModel([
    {
      _id: applicationId,
      awardId,
      applicantId,
      referenceCode: "AGA-0001",
      judgeProgress: [{ judgeId, status: "finished" }],
      judgmentsBy: [],
      finalAvgScore: null,
    },
  ]);

  const sent = { notifications: [], emails: [] };
  const { createExceptionsController } = require("../controller/global/exceptions");
  const controller = createExceptionsController({
    User,
    Prize,
    Category,
    Award,
    ApplicantEligibility,
    ExceptionLock: ApplicantEligibility,
    AuditLog,
    ApplicationNote,
    registry: [
      {
        key: "appreciation-general",
        Evaluation,
        Application,
        scoring: require("../utils/appreciation/general/scoring"),
      },
    ],
    scientificApplicationModels: [],
    sendNotification: async (payload) => {
      sent.notifications.push(payload);
      return { notification: payload };
    },
    sendNoteEmail: async (payload) => {
      sent.emails.push(payload);
    },
  });

  return {
    controller,
    sent,
    ids: {
      adminId,
      supervisorId,
      applicantId,
      judgeId,
      prize1,
      prize2,
      scientificPrize,
      sector1,
      sector2,
      awardId,
      applicationId,
      evaluationId,
    },
    models: { User, Prize, Category, Award, ApplicantEligibility, ExceptionLock: ApplicantEligibility, AuditLog, ApplicationNote, Evaluation, Application },
    adminReq: (overrides = {}) =>
      reqOf({ user: { _id: adminId, role: "admin" }, ...overrides }),
  };
};

// ── 4: قفل ثانٍ نشط على الثلاثية نفسها = 409 ──
test("exceptions: a second active lock on the same (applicant, prize, sector) returns 409", async () => {
  const env = buildEnv();
  const body = {
    userId: env.ids.applicantId,
    prizeId: env.ids.prize1,
    sectorId: env.ids.sector1,
    startYear: 2025,
    releaseYear: 2030,
    reason: "قرار لجنة",
  };
  const first = resOf();
  await env.controller.createEligibility(env.adminReq({ body }), first, nextFail);
  assert.equal(first.statusCode, 201, JSON.stringify(first.body));
  assert.equal(first.body.data.origin, "exception");
  assert.equal(first.body.data.userId, env.ids.applicantId);
  assert.equal(first.body.data.prizeId, env.ids.prize1);

  const second = resOf();
  await env.controller.createEligibility(env.adminReq({ body }), second, nextFail);
  assert.equal(second.statusCode, 409);
  assert.equal(second.body.code, "ELIGIBILITY_ALREADY_EXISTS");

  // الأسماء القديمة (applicant/prize/sector) مقبولة أيضًا بنفس المستند ونفس الـ409.
  const legacy = resOf();
  await env.controller.createLock(
    env.adminReq({
      body: {
        applicant: env.ids.applicantId,
        prize: env.ids.prize1,
        sector: env.ids.sector1,
        startYear: 2025,
        releaseYear: 2030,
      },
    }),
    legacy,
    nextFail,
  );
  assert.equal(legacy.statusCode, 409);
  assert.equal(legacy.body.code, "ELIGIBILITY_ALREADY_EXISTS");
  assert.equal(env.models.ApplicantEligibility._store.length, 1);
});

test("exceptions: creating a lock on scientific publishing is refused (400)", async () => {
  const env = buildEnv();
  // قطاع متصل بالجائزة العلمية حتى لا يسبق فحص القطاع فحصَ النوع
  env.models.Category.create({ title: "العلوم والبحث العلمى التطبيقى", type: env.ids.scientificPrize }).then(() => {});
  const sectorRow = env.models.Category._store.find((s) => s.type === env.ids.scientificPrize);
  const res = resOf();
  await env.controller.createLock(
    env.adminReq({
      body: {
        applicant: env.ids.applicantId,
        prize: env.ids.scientificPrize,
        sector: sectorRow ? sectorRow._id : env.ids.sector1,
        startYear: 2025,
        releaseYear: 2030,
      },
    }),
    res,
    nextFail,
  );
  assert.equal(res.statusCode, 400);
});

// ── 5+6+7: حفظ التحكيم يعيد الحساب، والحد الأقصى، وسجل لكل حقل ──
test("exceptions: saving an evaluation recomputes group totals and grand total, ignoring sent totals", async () => {
  const env = buildEnv();
  const res = resOf();
  await env.controller.updateEvaluation(
    env.adminReq({
      params: { id: env.ids.evaluationId },
      body: {
        reason: "تصحيح درجة",
        evaluation: {
          scipScore: { total: 999, hindexScore: 20, citationsScore: 15 },
          scientificActivity: { total: 999, awardsGrantsPatents: 5 },
          communityActivity: { total: 999, communityActivitySub: 10, administrativePositions: 5 },
          finalScore: 999,
        },
      },
    }),
    res,
    nextFail,
  );
  assert.equal(res.statusCode, 200, JSON.stringify(res.body));
  const stored = env.models.Evaluation._store[0].evaluation;
  assert.equal(stored.scipScore.total, 35);
  assert.equal(stored.scientificActivity.total, 5);
  assert.equal(stored.communityActivity.total, 15);
  assert.equal(stored.finalScore, 55);
  assert.equal(env.models.Application._store[0].finalAvgScore, 55);

  // سجل تدقيق واحد لكل حقل متغير (بنود فقط، لا إجماليات مشتقة) مع الفاعل والدور والسبب
  const audits = env.models.AuditLog._store.filter((a) => a.entityType === "evaluation");
  const fields = audits.map((a) => a.field).sort();
  assert.deepEqual(fields, [
    "evaluation.communityActivity.administrativePositions",
    "evaluation.communityActivity.communityActivitySub",
    "evaluation.scientificActivity.awardsGrantsPatents",
    "evaluation.scipScore.citationsScore",
    "evaluation.scipScore.hindexScore",
  ]);
  for (const audit of audits) {
    assert.equal(String(audit.actor), env.ids.adminId);
    assert.equal(audit.actorRole, "admin");
    assert.equal(audit.reason, "تصحيح درجة");
  }
  assert.equal(res.body.changes, 5);
});

test("exceptions: a score above its criterion max returns 400 naming the criterion", async () => {
  const env = buildEnv();
  const res = resOf();
  await env.controller.updateEvaluation(
    env.adminReq({
      params: { id: env.ids.evaluationId },
      body: { evaluation: { scipScore: { hindexScore: 26 } } },
    }),
    res,
    nextFail,
  );
  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /H-index/);
  assert.equal(res.body.field, "scipScore.hindexScore");
  assert.equal(env.models.Evaluation._store[0].evaluation.scipScore.hindexScore, 10, "nothing saved");
});

test("exceptions: judging status back to started reopens the evaluation and is logged", async () => {
  const env = buildEnv();
  const res = resOf();
  await env.controller.updateEvaluation(
    env.adminReq({
      params: { id: env.ids.evaluationId },
      body: {
        evaluation: {},
        judgingStatus: "started",
        reason: "إرجاع للتحكيم",
      },
    }),
    res,
    nextFail,
  );
  assert.equal(res.statusCode, 200, JSON.stringify(res.body));
  assert.equal(env.models.Application._store[0].judgeProgress[0].status, "started");
  assert.equal(env.models.Evaluation._store[0].lockedByJudgeAt, null, "reopened");
  const audits = env.models.AuditLog._store.filter((a) => a.entityType === "evaluation");
  assert.ok(audits.some((a) => a.field === "judgingStatus" && a.before === "finished" && a.after === "started"));
});

// ── 8: الاسترجاع يعيد القيمة القديمة ويكتب سجلًا خاصًا به ──
test("exceptions: restore re-applies the old value and writes its own AuditLog row", async () => {
  const env = buildEnv();
  const saveRes = resOf();
  await env.controller.updateEvaluation(
    env.adminReq({
      params: { id: env.ids.evaluationId },
      body: { evaluation: { scipScore: { hindexScore: 20 } }, reason: "رفع" },
    }),
    saveRes,
    nextFail,
  );
  assert.equal(saveRes.statusCode, 200);
  const audit = env.models.AuditLog._store.find(
    (a) => a.entityType === "evaluation" && a.field === "evaluation.scipScore.hindexScore",
  );
  assert.ok(audit, "original audit row exists");
  assert.equal(audit.before, 10);
  const auditCountBefore = env.models.AuditLog._store.length;

  const restoreRes = resOf();
  await env.controller.restoreHistory(
    env.adminReq({ params: { id: String(audit._id) }, body: {} }),
    restoreRes,
    nextFail,
  );
  assert.equal(restoreRes.statusCode, 200, JSON.stringify(restoreRes.body));
  assert.equal(env.models.Evaluation._store[0].evaluation.scipScore.hindexScore, 10);
  assert.equal(env.models.AuditLog._store.length, auditCountBefore + 1, "restore writes its own row");
  const restoreRow = env.models.AuditLog._store[env.models.AuditLog._store.length - 1];
  assert.equal(restoreRow.field, "evaluation.scipScore.hindexScore");
  assert.equal(restoreRow.before, 20);
  assert.equal(restoreRow.after, 10);
});

test("exceptions: restore on a deleted lock is refused with 400", async () => {
  const env = buildEnv();
  const createRes = resOf();
  await env.controller.createLock(
    env.adminReq({
      body: {
        applicant: env.ids.applicantId,
        prize: env.ids.prize1,
        sector: env.ids.sector1,
        startYear: 2025,
        releaseYear: 2030,
      },
    }),
    createRes,
    nextFail,
  );
  const lockId = createRes.body.data._id;
  const updRes = resOf();
  await env.controller.updateLock(
    env.adminReq({ params: { id: lockId }, body: { releaseYear: 2032 } }),
    updRes,
    nextFail,
  );
  assert.equal(updRes.statusCode, 200);
  const delRes = resOf();
  await env.controller.deleteLock(env.adminReq({ params: { id: lockId }, body: {} }), delRes, nextFail);
  assert.equal(delRes.statusCode, 200);

  const audit = env.models.AuditLog._store.find(
    (a) => a.entityType === "eligibility" && a.field === "releaseYear",
  );
  assert.ok(audit, "eligibility audit row exists");
  const restoreRes = resOf();
  await env.controller.restoreHistory(
    env.adminReq({ params: { id: String(audit._id) }, body: {} }),
    restoreRes,
    nextFail,
  );
  assert.equal(restoreRes.statusCode, 400);
  assert.equal(restoreRes.body.code, "RESTORE_NOT_SAFE");
  assert.equal(env.models.ExceptionLock._store[0].releaseYear, 2032);
});

// ── 9+10: الملاحظات — الظهور للمتقدم، وإشعار وبريد واحد ──
test("exceptions: a hidden note is absent from applicant endpoints; a visible one is present", async () => {
  const env = buildEnv();
  const hidden = resOf();
  await env.controller.createNote(
    env.adminReq({
      body: {
        targetType: "application",
        targetId: env.ids.applicationId,
        body: "ملاحظة داخلية",
        visibleToApplicant: false,
      },
    }),
    hidden,
    nextFail,
  );
  assert.equal(hidden.statusCode, 201, JSON.stringify(hidden.body));

  const visible = resOf();
  await env.controller.createNote(
    env.adminReq({
      body: {
        targetType: "application",
        targetId: env.ids.applicationId,
        body: "ملاحظة ظاهرة",
        visibleToApplicant: true,
      },
    }),
    visible,
    nextFail,
  );
  assert.equal(visible.statusCode, 201);

  const mine = resOf();
  await env.controller.listApplicantNotes(
    reqOf({ user: { _id: env.ids.applicantId, role: "applicant" } }),
    mine,
    nextFail,
  );
  assert.equal(mine.statusCode, 200, JSON.stringify(mine.body));
  const bodies = mine.body.data.map((n) => n.body);
  assert.deepEqual(bodies, ["ملاحظة ظاهرة"]);
});

test("exceptions: notifyApplicant sends exactly one notification and one email to the applicant", async () => {
  const env = buildEnv();
  const res = resOf();
  await env.controller.createNote(
    env.adminReq({
      body: {
        targetType: "application",
        targetId: env.ids.applicationId,
        body: "يُرجى استكمال مستند",
        visibleToApplicant: true,
        notifyApplicant: true,
      },
    }),
    res,
    nextFail,
  );
  assert.equal(res.statusCode, 201, JSON.stringify(res.body));
  assert.equal(env.sent.notifications.length, 1);
  assert.equal(env.sent.emails.length, 1);
  assert.equal(env.sent.notifications[0].message, "يُرجى استكمال مستند");
  assert.equal(env.sent.emails[0].to, "app@svu.edu.eg");

  const res2 = resOf();
  await env.controller.createNote(
    env.adminReq({
      body: {
        targetType: "evaluation",
        targetId: env.ids.evaluationId,
        body: "من غير إشعار",
        visibility: "judge",
        notifyApplicant: false,
      },
    }),
    res2,
    nextFail,
  );
  assert.equal(res2.statusCode, 201);
  // لا إشعار ثانٍ للمتقدم، لكن المحكم يُشعَر لأن الهدف تحكيمه.
  assert.equal(
    env.sent.notifications.filter((n) => String(n.userId) === env.ids.applicantId).length,
    1,
    "no second applicant notification",
  );
  assert.equal(env.sent.emails.filter((m) => m.to === "app@svu.edu.eg").length, 1, "no second applicant email");
  const judgeNotifications = env.sent.notifications.filter(
    (n) => String(n.userId) === env.ids.judgeId,
  );
  assert.equal(judgeNotifications.length, 1, "judge is notified on his evaluation");
  assert.equal(judgeNotifications[0].notificationType, "judge_note");
  assert.equal(env.sent.emails.filter((m) => m.to === "judge@svu.edu.eg").length, 1);
  assert.equal(res2.body.judgeNotified, true);
});

// ── 11: الحارس — محكّم/متقدم 403 على كل مسارات الاستثناءات ──
test("exceptions: allowRoles('admin','supervisor') refuses judge and applicant with 403", async () => {
  delete require.cache[require.resolve("../middleware/auth")];
  const auth = require("../middleware/auth");
  const guard = auth.allowRoles("admin", "supervisor");
  for (const role of ["judge", "applicant"]) {
    const res = resOf();
    let passed = false;
    guard({ user: { _id: oid(), role } }, res, () => {
      passed = true;
    });
    assert.equal(passed, false);
    assert.equal(res.statusCode, 403, `${role} must be refused`);
  }
  for (const role of ["admin", "supervisor"]) {
    let passed = false;
    guard({ user: { _id: oid(), role } }, resOf(), () => {
      passed = true;
    });
    assert.equal(passed, true, `${role} must pass`);
  }
});

test("exceptions: router refuses judge/applicant tokens with 403 and anonymous with 401", async () => {
  const express = require("express");
  const exceptionsRouter = require("../routes/global/exceptions");
  const app = express();
  app.use(express.json());
  app.use("/api/admin/exceptions", exceptionsRouter);

  const server = app.listen(0);
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}/api/admin/exceptions`;
  const tokenFor = (role) =>
    jwt.sign({ id: oid(), role }, process.env.JWT_SECRET, { algorithm: "HS256" });

  try {
    const paths = [
      "/eligibility",
      "/eligibility/candidates",
      "/locks",
      "/locks/candidates",
      "/evaluations",
      "/notes",
      "/counts",
      "/history?entityType=lock",
      "/history?entityType=eligibility",
      `/${oid()}/history`,
    ];
    for (const role of ["judge", "applicant"]) {
      for (const path of paths) {
        const response = await fetch(`${base}${path}`, {
          headers: { Authorization: `Bearer ${tokenFor(role)}` },
        });
        assert.equal(response.status, 403, `${role} GET ${path} must be 403, got ${response.status}`);
      }
      const postResponse = await fetch(`${base}/notes`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${tokenFor(role)}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ targetType: "application", targetId: oid(), body: "x" }),
      });
      assert.equal(postResponse.status, 403, `${role} POST /notes must be 403`);
    }
    const anon = await fetch(`${base}/locks`);
    assert.equal(anon.status, 401);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

// ── سجل تعديلات الطلبات: تعديل حقلين = صفان بـbefore/after وentityType=application ──
test("application audit: editing two fields writes two rows with before and after", async () => {
  const { takeSnapshot, auditApplicationUpdate } = require("../utils/applicationAudit");
  const { createAuditWriter } = require("../utils/auditWriter");
  const AuditLog = makeFakeModel([]);
  const adminId = oid();
  const applicationId = oid();
  const paths = {
    status: {},
    referenceCode: {},
    grievanceReason: {},
    statusReason: {},
  };
  const beforeDoc = {
    _id: applicationId,
    status: "draft",
    referenceCode: "AGA-0001",
    grievanceReason: null,
    statusReason: "old",
    schema: { paths },
    toObject() {
      return {
        _id: applicationId,
        status: "draft",
        referenceCode: "AGA-0001",
        grievanceReason: null,
      };
    },
  };
  const afterDoc = {
    _id: applicationId,
    status: "pending",
    referenceCode: "AGA-0001",
    grievanceReason: "سبب التظلم",
    schema: { paths },
    toObject() {
      return {
        _id: applicationId,
        status: "pending",
        referenceCode: "AGA-0001",
        grievanceReason: "سبب التظلم",
      };
    },
  };
  const writer = createAuditWriter({ AuditLog, now: () => new Date("2026-12-12T00:00:00Z") });
  const created = await auditApplicationUpdate(
    { user: { _id: adminId, role: "admin" } },
    {
      applicationId,
      before: takeSnapshot(beforeDoc),
      after: afterDoc,
      bodyKeys: ["status", "referenceCode", "grievanceReason", "statusReason"],
    },
    writer,
  );
  assert.equal(AuditLog._store.length, 2);
  assert.equal(created.length, 2);
  for (const row of AuditLog._store) {
    assert.equal(row.entityType, "application");
    assert.equal(String(row.entityId), applicationId);
    assert.equal(String(row.actor), adminId);
    assert.equal(row.actorRole, "admin");
  }
  const byField = Object.fromEntries(AuditLog._store.map((row) => [row.field, row]));
  assert.deepEqual(Object.keys(byField).sort(), ["grievanceReason", "status"]);
  assert.equal(byField.status.before, "draft");
  assert.equal(byField.status.after, "pending");
  assert.equal(byField.grievanceReason.before, null);
  assert.equal(byField.grievanceReason.after, "سبب التظلم");
});

test("application audit: history endpoint accepts entityType=application, restore is refused, counts include applications", async () => {
  const env = buildEnv();
  const applicationId = env.ids.applicationId;
  const row = await env.models.AuditLog.create({
    entityType: "application",
    entityId: applicationId,
    field: "status",
    before: "draft",
    after: "pending",
    actor: env.ids.adminId,
    actorRole: "admin",
    at: new Date("2026-12-12T00:00:00Z"),
  });

  const historyRes = resOf();
  await env.controller.getHistory(
    env.adminReq({ params: { entityType: "application", entityId: applicationId } }),
    historyRes,
    nextFail,
  );
  assert.equal(historyRes.statusCode, 200, JSON.stringify(historyRes.body));
  assert.equal(historyRes.body.total, 1);
  assert.equal(historyRes.body.data[0].entityType, "application");
  assert.equal(historyRes.body.data[0].field, "status");

  const restoreRes = resOf();
  await env.controller.restoreHistory(
    env.adminReq({ params: { id: String(row._id) }, body: {} }),
    restoreRes,
    nextFail,
  );
  assert.equal(restoreRes.statusCode, 400);
  assert.equal(restoreRes.body.code, "RESTORE_NOT_SAFE");

  const countsRes = resOf();
  await env.controller.getCounts(env.adminReq({}), countsRes, nextFail);
  assert.equal(countsRes.statusCode, 200, JSON.stringify(countsRes.body));
  assert.equal(countsRes.body.data.applications, 1);
});

// ── 1: مرشحو القفل ──
test("exceptions: lock candidates returns last participation per trio, searchable, excluding locked and scientific", async () => {
  const env = buildEnv();
  env.models.Application._store[0].createdAt = new Date("2024-03-01T00:00:00Z");
  env.models.Application._store[0].status = "pending";
  env.models.Application._store.push({
    _id: oid(),
    awardId: env.ids.awardId,
    applicantId: env.ids.applicantId,
    referenceCode: "AGA-OLD",
    createdAt: new Date("2021-01-01T00:00:00Z"),
    status: "pending",
  });
  // طلب على الجائزة العلمية: لا ينفع مرشح قفل أبدًا.
  const sciSectorId = oid();
  env.models.Category._store.push({ _id: sciSectorId, title: "العلوم والبحث العلمى التطبيقى", type: env.ids.scientificPrize });
  const sciAwardId = oid();
  env.models.Award._store.push({ _id: sciAwardId, type: env.ids.scientificPrize, category: sciSectorId });
  env.models.Application._store.push({
    _id: oid(),
    awardId: sciAwardId,
    applicantId: env.ids.applicantId,
    referenceCode: "SCI-1",
    createdAt: new Date("2025-01-01T00:00:00Z"),
    status: "pending",
  });
  // مسودة لم تُحتسب مشاركة بعد.
  const draftAwardId = oid();
  env.models.Award._store.push({ _id: draftAwardId, type: env.ids.prize2, category: env.ids.sector2 });
  env.models.Application._store.push({
    _id: oid(),
    awardId: draftAwardId,
    applicantId: env.ids.applicantId,
    referenceCode: "DRAFT-1",
    createdAt: new Date("2025-06-01T00:00:00Z"),
    status: "draft",
  });

  const res = resOf();
  await env.controller.listLockCandidates(env.adminReq({ query: { q: "متقدم" } }), res, nextFail);
  assert.equal(res.statusCode, 200, JSON.stringify(res.body));
  assert.equal(res.body.total, 1);
  const candidate = res.body.data[0];
  assert.equal(candidate.applicant.fullName, "متقدم اختبار");
  assert.equal(candidate.applicant.email, "app@svu.edu.eg");
  assert.equal(candidate.prize.title, "جائزة الجامعة التقديرية");
  assert.equal(candidate.sector.title, "العلوم والبحث العلمى التطبيقى");
  assert.equal(candidate.startYear, 2024);
  assert.equal(candidate.releaseYear, 2029);
  assert.equal(candidate.lastParticipationYear, 2024);
  assert.equal(candidate.lastParticipation.referenceCode, "AGA-0001");
  assert.equal(candidate.applicationId, env.ids.applicationId);

  const byEmail = resOf();
  await env.controller.listLockCandidates(env.adminReq({ query: { q: "app@svu" } }), byEmail, nextFail);
  assert.equal(byEmail.body.total, 1);

  const noMatch = resOf();
  await env.controller.listLockCandidates(env.adminReq({ query: { q: "غير موجود إطلاقًا" } }), noMatch, nextFail);
  assert.equal(noMatch.body.total, 0);

  // بعد قفل الثلاثية نفسها يخرج المرشح من القائمة.
  const lockRes = resOf();
  await env.controller.createLock(
    env.adminReq({
      body: {
        applicant: env.ids.applicantId,
        prize: env.ids.prize1,
        sector: env.ids.sector1,
        startYear: 2024,
        releaseYear: 2029,
      },
    }),
    lockRes,
    nextFail,
  );
  assert.equal(lockRes.statusCode, 201, JSON.stringify(lockRes.body));
  const afterLock = resOf();
  await env.controller.listLockCandidates(env.adminReq({ query: {} }), afterLock, nextFail);
  assert.equal(afterLock.body.total, 0, "already-locked trio is excluded");
});

// ── 2: from/to في الليستات الأربع + notesCount ──
test("exceptions: from/to filter locks, evaluations, notes and applications and totals follow", async () => {
  const env = buildEnv();
  const jan = { from: "2026-01-01T00:00:00.000Z", to: "2026-01-31T23:59:59.999Z" };
  const feb = { from: "2026-02-01T00:00:00.000Z", to: "2026-02-28T23:59:59.999Z" };

  env.models.ExceptionLock._store.push(
    {
      _id: oid(), userId: env.ids.applicantId, prizeId: env.ids.prize1, sectorId: env.ids.sector1, origin: "exception",
      startYear: 2020, releaseYear: 2025, active: true,
      createdAt: new Date("2026-01-10T00:00:00Z"), updatedAt: new Date("2026-01-10T00:00:00Z"),
    },
    {
      _id: oid(), userId: env.ids.applicantId, prizeId: env.ids.prize2, sectorId: env.ids.sector2, origin: "exception",
      startYear: 2020, releaseYear: 2025, active: true,
      createdAt: new Date("2025-06-10T00:00:00Z"), updatedAt: new Date("2026-01-20T00:00:00Z"),
    },
  );
  const locksJan = resOf();
  await env.controller.listLocks(env.adminReq({ query: jan }), locksJan, nextFail);
  assert.equal(locksJan.body.total, 1, "from/to filters on createdAt only");
  const locksFeb = resOf();
  await env.controller.listLocks(env.adminReq({ query: feb }), locksFeb, nextFail);
  assert.equal(locksFeb.body.total, 0);

  env.models.Evaluation._store[0].createdAt = new Date("2026-01-05T00:00:00Z");
  env.models.Application._store[0].createdAt = new Date("2026-01-20T00:00:00Z");

  const noteRes = resOf();
  await env.controller.createNote(
    env.adminReq({ body: { targetType: "evaluation", targetId: env.ids.evaluationId, body: "ملاحظة عدّ" } }),
    noteRes,
    nextFail,
  );
  assert.equal(noteRes.statusCode, 201, JSON.stringify(noteRes.body));
  env.models.ApplicationNote._store[0].createdAt = new Date("2026-01-15T00:00:00Z");

  const evalsJan = resOf();
  await env.controller.listEvaluations(env.adminReq({ query: jan }), evalsJan, nextFail);
  assert.equal(evalsJan.body.total, 1);
  assert.equal(evalsJan.body.data[0].notesCount, 1);
  const evalsFeb = resOf();
  await env.controller.listEvaluations(env.adminReq({ query: feb }), evalsFeb, nextFail);
  assert.equal(evalsFeb.body.total, 0);

  const appsJan = resOf();
  await env.controller.listApplications(env.adminReq({ query: jan }), appsJan, nextFail);
  assert.equal(appsJan.body.total, 1);
  const appsFeb = resOf();
  await env.controller.listApplications(env.adminReq({ query: feb }), appsFeb, nextFail);
  assert.equal(appsFeb.body.total, 0);

  const notesJan = resOf();
  await env.controller.listNotes(env.adminReq({ query: jan }), notesJan, nextFail);
  assert.equal(notesJan.body.total, 1);
  const notesFeb = resOf();
  await env.controller.listNotes(env.adminReq({ query: feb }), notesFeb, nextFail);
  assert.equal(notesFeb.body.total, 0);

  const invalid = resOf();
  await env.controller.listNotes(env.adminReq({ query: { from: "junk" } }), invalid, nextFail);
  assert.equal(invalid.statusCode, 400);
  assert.equal(invalid.body.code, "INVALID_DATE");
});

// ── 3: إشعار المحكم وقائمة ملاحظاته ──
test("exceptions: judge-targeted notes notify the judge and listJudgeNotes returns only his notes", async () => {
  const env = buildEnv();
  const judgeNote = resOf();
  await env.controller.createNote(
    env.adminReq({
      body: { targetType: "judge", targetId: env.ids.judgeId, body: "ملاحظة للمحكم", visibility: "judge" },
    }),
    judgeNote,
    nextFail,
  );
  assert.equal(judgeNote.statusCode, 201, JSON.stringify(judgeNote.body));
  assert.equal(judgeNote.body.judgeNotified, true);
  assert.equal(judgeNote.body.data.notifyJudge, true);
  assert.equal(
    env.sent.notifications.filter((n) => String(n.userId) === env.ids.judgeId).length,
    1,
  );

  const silent = resOf();
  await env.controller.createNote(
    env.adminReq({
      body: {
        targetType: "judge",
        targetId: env.ids.judgeId,
        body: "بدون إشعار",
        visibility: "judge",
        notifyJudge: false,
      },
    }),
    silent,
    nextFail,
  );
  assert.equal(silent.body.judgeNotified, false);
  assert.equal(
    env.sent.notifications.filter((n) => String(n.userId) === env.ids.judgeId).length,
    1,
    "explicit notifyJudge:false suppresses the judge notification",
  );

  await env.controller.createNote(
    env.adminReq({
      body: { targetType: "evaluation", targetId: env.ids.evaluationId, body: "على تحكيمك", visibility: "judge" },
    }),
    resOf(),
    nextFail,
  );
  await env.controller.createNote(
    env.adminReq({ body: { targetType: "application", targetId: env.ids.applicationId, body: "على الطلب فقط" } }),
    resOf(),
    nextFail,
  );

  const mine = resOf();
  await env.controller.listJudgeNotes(
    reqOf({ user: { _id: env.ids.judgeId, role: "judge" } }),
    mine,
    nextFail,
  );
  assert.equal(mine.statusCode, 200, JSON.stringify(mine.body));
  const bodies = mine.body.data.map((n) => n.body).sort();
  assert.deepEqual(bodies, ["بدون إشعار", "على تحكيمك", "ملاحظة للمحكم"]);

  // نفس مسار المتقدم يخدم المحكم بتوكنه بقائمة ملاحظاته هو.
  const viaApplicantRoute = resOf();
  await env.controller.listApplicantNotes(
    reqOf({ user: { _id: env.ids.judgeId, role: "judge" } }),
    viaApplicantRoute,
    nextFail,
  );
  assert.equal(viaApplicantRoute.body.total, mine.body.total);
});

// ── 4: verdict في updateEvaluation ──
test("exceptions: updateEvaluation accepts verdict/statusOfJudgment, audits and restores it", async () => {
  const env = buildEnv();
  const res = resOf();
  await env.controller.updateEvaluation(
    env.adminReq({
      params: { id: env.ids.evaluationId },
      body: { evaluation: {}, verdict: "مقبول", judgingStatus: "started", reason: "حكم" },
    }),
    res,
    nextFail,
  );
  assert.equal(res.statusCode, 200, JSON.stringify(res.body));
  assert.equal(env.models.Evaluation._store[0].statusOfJudgment, "مقبول");
  assert.equal(res.body.data.statusOfJudgment, "مقبول");
  const verdictAudit = env.models.AuditLog._store.find((a) => a.field === "statusOfJudgment");
  assert.ok(verdictAudit, "verdict change is audited");
  assert.equal(verdictAudit.before, "قيد المراجعة");
  assert.equal(verdictAudit.after, "مقبول");

  const invalid = resOf();
  await env.controller.updateEvaluation(
    env.adminReq({
      params: { id: env.ids.evaluationId },
      body: { evaluation: {}, verdict: "حكم مخترع" },
    }),
    invalid,
    nextFail,
  );
  assert.equal(invalid.statusCode, 400);
  assert.equal(invalid.body.code, "INVALID_VERDICT");
  assert.equal(env.models.Evaluation._store[0].statusOfJudgment, "مقبول", "nothing saved on invalid verdict");

  // الاسم المطابق للموديل يعمل أيضًا، والحكم وحده من غير درجات يكفي.
  const alias = resOf();
  await env.controller.updateEvaluation(
    env.adminReq({
      params: { id: env.ids.evaluationId },
      body: { statusOfJudgment: "مرفوض" },
    }),
    alias,
    nextFail,
  );
  assert.equal(alias.statusCode, 200, JSON.stringify(alias.body));
  assert.equal(env.models.Evaluation._store[0].statusOfJudgment, "مرفوض");
  assert.equal(env.models.Application._store[0].finalAvgScore, null, "rejected verdict excluded from average");

  const restoreRes = resOf();
  await env.controller.restoreHistory(
    env.adminReq({ params: { id: String(verdictAudit._id) }, body: {} }),
    restoreRes,
    nextFail,
  );
  assert.equal(restoreRes.statusCode, 200, JSON.stringify(restoreRes.body));
  assert.equal(env.models.Evaluation._store[0].statusOfJudgment, "قيد المراجعة");
});

// ── 5: openedEarlyFrom محفوظة في الشكل الجديد — اختيارية، تُتحقق وتُسرّد ──
test("exceptions: openedEarlyFrom is optional, validated and serialized on eligibility", async () => {
  const env = buildEnv();
  const invalid = resOf();
  await env.controller.createEligibility(
    env.adminReq({
      body: {
        userId: env.ids.applicantId,
        prizeId: env.ids.prize1,
        sectorId: env.ids.sector1,
        startYear: 2025,
        releaseYear: 2030,
        openedEarlyFrom: "not-a-date",
      },
    }),
    invalid,
    nextFail,
  );
  assert.equal(invalid.statusCode, 400, JSON.stringify(invalid.body));
  assert.equal(invalid.body.code, "INVALID_OPENED_EARLY_FROM");
  assert.equal(env.models.ExceptionLock._store.length, 0, "nothing saved on invalid date");

  const created = resOf();
  await env.controller.createEligibility(
    env.adminReq({
      body: {
        userId: env.ids.applicantId,
        prizeId: env.ids.prize1,
        sectorId: env.ids.sector1,
        startYear: 2025,
        releaseYear: 2030,
        reason: "قرار لجنة",
      },
    }),
    created,
    nextFail,
  );
  assert.equal(created.statusCode, 201, JSON.stringify(created.body));
  assert.equal(created.body.data.openedEarlyFrom, null, "omitted openedEarlyFrom stays null");
  assert.equal(created.body.data.origin, "exception");

  const updated = resOf();
  await env.controller.updateEligibility(
    env.adminReq({
      params: { id: created.body.data._id },
      body: { releaseYear: 2032, openedEarlyFrom: "2026-01-01T00:00:00.000Z" },
    }),
    updated,
    nextFail,
  );
  assert.equal(updated.statusCode, 200, JSON.stringify(updated.body));
  assert.equal(updated.body.changes, 2, "releaseYear and openedEarlyFrom changed on the same doc");
  assert.equal(String(updated.body.data._id), String(created.body.data._id), "same _id");
  assert.equal(env.models.ExceptionLock._store.length, 1, "edit creates no new doc");
  assert.equal(env.models.ExceptionLock._store[0].releaseYear, 2032);
  assert.equal(
    new Date(env.models.ExceptionLock._store[0].openedEarlyFrom).toISOString(),
    "2026-01-01T00:00:00.000Z",
  );
  assert.ok("openedEarlyFrom" in updated.body.data, "openedEarlyFrom is serialized");
});

// ── قفل نشط واحد لكل ثلاثية مهما اختلفت الفترة (§2)؛ بعد الحذف الناعم يُسمح بمستند جديد ──
test("exceptions: one active eligibility per (user, prize, sector) regardless of period", async () => {
  const env = buildEnv();
  const bodyFor = (releaseYear) => ({
    userId: env.ids.applicantId,
    prizeId: env.ids.prize1,
    sectorId: env.ids.sector1,
    startYear: 2025,
    releaseYear,
  });
  const first = resOf();
  await env.controller.createEligibility(env.adminReq({ body: bodyFor(2030) }), first, nextFail);
  assert.equal(first.statusCode, 201, JSON.stringify(first.body));

  const otherYear = resOf();
  await env.controller.createEligibility(env.adminReq({ body: bodyFor(2035) }), otherYear, nextFail);
  assert.equal(otherYear.statusCode, 409, "same trio, different releaseYear is refused while one is active");
  assert.equal(otherYear.body.code, "ELIGIBILITY_ALREADY_EXISTS");
  assert.equal(env.models.ExceptionLock._store.length, 1);

  const sameYear = resOf();
  await env.controller.createEligibility(env.adminReq({ body: bodyFor(2030) }), sameYear, nextFail);
  assert.equal(sameYear.statusCode, 409);
  assert.equal(sameYear.body.code, "ELIGIBILITY_ALREADY_EXISTS");

  // حذف ناعم (active:false) على نفس المستند، ثم إنشاء جديد مسموح
  const delRes = resOf();
  await env.controller.deleteEligibility(
    env.adminReq({ params: { id: first.body.data._id }, body: {} }),
    delRes,
    nextFail,
  );
  assert.equal(delRes.statusCode, 200, JSON.stringify(delRes.body));
  assert.equal(env.models.ExceptionLock._store[0].active, false, "soft delete keeps the same doc");
  assert.equal(env.models.ExceptionLock._store.length, 1);

  const recreated = resOf();
  await env.controller.createEligibility(env.adminReq({ body: bodyFor(2035) }), recreated, nextFail);
  assert.equal(recreated.statusCode, 201, JSON.stringify(recreated.body));
  assert.equal(env.models.ExceptionLock._store.length, 2);
  assert.equal(env.models.ExceptionLock._store[1].releaseYear, 2035);
});

// ── v9-6+7: فلاتر وباجينيشن الطلبات، وفلترا سنة القفل في الأقفال ──
test("exceptions: listApplications supports prize/sector/status and paging; listLocks supports releaseYear/startYear", async () => {
  const env = buildEnv();
  env.models.Application._store[0].status = "pending";
  env.models.Application._store[0].createdAt = new Date("2026-01-05T00:00:00Z");
  const award2 = oid();
  env.models.Award._store.push({ _id: award2, type: env.ids.prize2, category: env.ids.sector2 });
  env.models.Application._store.push({
    _id: oid(),
    awardId: award2,
    applicantId: env.ids.applicantId,
    referenceCode: "P2-0001",
    status: "under_review",
    createdAt: new Date("2026-02-05T00:00:00Z"),
  });

  const byPrize = resOf();
  await env.controller.listApplications(env.adminReq({ query: { prize: env.ids.prize2 } }), byPrize, nextFail);
  assert.equal(byPrize.body.total, 1);
  assert.equal(byPrize.body.data[0].referenceCode, "P2-0001");

  const bySector = resOf();
  await env.controller.listApplications(env.adminReq({ query: { sectorId: env.ids.sector1 } }), bySector, nextFail);
  assert.equal(bySector.body.total, 1);
  assert.equal(bySector.body.data[0].referenceCode, "AGA-0001");

  const byStatus = resOf();
  await env.controller.listApplications(env.adminReq({ query: { status: "pending" } }), byStatus, nextFail);
  assert.equal(byStatus.body.total, 1);

  const page1 = resOf();
  await env.controller.listApplications(env.adminReq({ query: { page: 1, limit: 1 } }), page1, nextFail);
  assert.equal(page1.body.total, 2);
  assert.equal(page1.body.pages, 2);
  assert.equal(page1.body.page, 1);
  assert.equal(page1.body.data.length, 1);
  const page2 = resOf();
  await env.controller.listApplications(env.adminReq({ query: { page: 2, limit: 1 } }), page2, nextFail);
  assert.equal(page2.body.data.length, 1);
  assert.notEqual(page2.body.data[0]._id, page1.body.data[0]._id);

  env.models.ExceptionLock._store.push(
    {
      _id: oid(), userId: env.ids.applicantId, prizeId: env.ids.prize1, sectorId: env.ids.sector1, origin: "exception",
      startYear: 2020, releaseYear: 2030, active: true,
      createdAt: new Date("2026-01-01T00:00:00Z"), updatedAt: new Date("2026-01-01T00:00:00Z"),
    },
    {
      _id: oid(), userId: env.ids.applicantId, prizeId: env.ids.prize2, sectorId: env.ids.sector2, origin: "exception",
      startYear: 2024, releaseYear: 2035, active: true,
      createdAt: new Date("2026-01-02T00:00:00Z"), updatedAt: new Date("2026-01-02T00:00:00Z"),
    },
  );
  const byRelease = resOf();
  await env.controller.listLocks(env.adminReq({ query: { releaseYear: "2035" } }), byRelease, nextFail);
  assert.equal(byRelease.body.total, 1);
  assert.equal(byRelease.body.data[0].releaseYear, 2035);
  const byStart = resOf();
  await env.controller.listLocks(env.adminReq({ query: { startYear: "2020" } }), byStart, nextFail);
  assert.equal(byStart.body.total, 1);
  assert.equal(byStart.body.data[0].startYear, 2020);
});

// ── v9-8: بحث نصي وفلاتر ظهور/إشعار في الملاحظات ──
test("exceptions: listNotes searches body, judge name and reference code, and filters by visibility and notify", async () => {
  const env = buildEnv();
  const make = async (body) => {
    const res = resOf();
    await env.controller.createNote(env.adminReq({ body }), res, nextFail);
    assert.equal(res.statusCode, 201, JSON.stringify(res.body));
    return res;
  };
  await make({ targetType: "judge", targetId: env.ids.judgeId, body: "تنبيه سرّي للمحكم" });
  await make({
    targetType: "application",
    targetId: env.ids.applicationId,
    body: "ملاحظة ظاهرة على الطلب",
    visibleToApplicant: false,
    notifyApplicant: true,
  });

  const byBody = resOf();
  await env.controller.listNotes(env.adminReq({ query: { search: "سرّي" } }), byBody, nextFail);
  assert.equal(byBody.body.total, 1);
  assert.match(byBody.body.data[0].body, /سرّي/);

  const byJudgeName = resOf();
  await env.controller.listNotes(env.adminReq({ query: { search: "محكم اختبار" } }), byJudgeName, nextFail);
  assert.equal(byJudgeName.body.total, 1);
  assert.equal(byJudgeName.body.data[0].targetType, "judge");

  const byCode = resOf();
  await env.controller.listNotes(env.adminReq({ query: { search: "AGA-0001" } }), byCode, nextFail);
  assert.equal(byCode.body.total, 1);
  assert.equal(byCode.body.data[0].targetType, "application");

  const hiddenOnly = resOf();
  await env.controller.listNotes(env.adminReq({ query: { visibleToApplicant: "false" } }), hiddenOnly, nextFail);
  assert.equal(hiddenOnly.body.total, 1);
  assert.equal(hiddenOnly.body.data[0].visibleToApplicant, false);

  const visibleOnly = resOf();
  await env.controller.listNotes(env.adminReq({ query: { visibleToApplicant: "true" } }), visibleOnly, nextFail);
  assert.equal(visibleOnly.body.total, 1);
  assert.equal(visibleOnly.body.data[0].visibleToApplicant, true);

  const notifyOnly = resOf();
  await env.controller.listNotes(env.adminReq({ query: { notifyApplicant: "true" } }), notifyOnly, nextFail);
  assert.equal(notifyOnly.body.total, 1);
  assert.equal(notifyOnly.body.data[0].notifyApplicant, true);
});

// ── v9-9+10: فلتر حالة الحكم، وgetCounts بالفلاتر ومن الريجستري ──
test("exceptions: listEvaluations filters by statusOfJudgment and getCounts follows list filters with registry applications", async () => {
  const env = buildEnv();
  const pending = resOf();
  await env.controller.listEvaluations(
    env.adminReq({ query: { statusOfJudgment: "قيد المراجعة" } }),
    pending,
    nextFail,
  );
  assert.equal(pending.body.total, 1);
  const accepted = resOf();
  await env.controller.listEvaluations(
    env.adminReq({ query: { statusOfJudgment: "مقبول" } }),
    accepted,
    nextFail,
  );
  assert.equal(accepted.body.total, 0);

  env.models.Evaluation._store[0].statusOfJudgment = "مرفوض";
  const rejected = resOf();
  await env.controller.listEvaluations(
    env.adminReq({ query: { verdict: "مرفوض" } }),
    rejected,
    nextFail,
  );
  assert.equal(rejected.body.total, 1);

  // العدد من الريجستري نفسه: لا سجلات تدقيق application هنا بعد، والعدد 1.
  assert.equal(env.models.AuditLog._store.filter((a) => a.entityType === "application").length, 0);
  const counts = resOf();
  await env.controller.getCounts(env.adminReq({ query: {} }), counts, nextFail);
  assert.equal(counts.statusCode, 200, JSON.stringify(counts.body));
  assert.equal(counts.body.data.applications, 1);
  assert.equal(counts.body.data.evaluations, 1);
  assert.equal(counts.body.data.locks, 0);
  assert.equal(counts.body.data.notes, 0);

  const countsFiltered = resOf();
  await env.controller.getCounts(
    env.adminReq({ query: { prize: env.ids.prize2, statusOfJudgment: "مرفوض" } }),
    countsFiltered,
    nextFail,
  );
  assert.equal(countsFiltered.body.data.applications, 0, "prize filter applies to applications count");
  assert.equal(countsFiltered.body.data.evaluations, 0, "prize filter applies to evaluations count");

  const countsRejected = resOf();
  await env.controller.getCounts(
    env.adminReq({ query: { statusOfJudgment: "مرفوض" } }),
    countsRejected,
    nextFail,
  );
  assert.equal(countsRejected.body.data.evaluations, 1);

  env.models.ExceptionLock._store.push({
    _id: oid(), userId: env.ids.applicantId, prizeId: env.ids.prize1, sectorId: env.ids.sector1, origin: "exception",
    startYear: 2020, releaseYear: 2030, active: true,
    createdAt: new Date("2026-01-10T00:00:00Z"), updatedAt: new Date("2026-01-10T00:00:00Z"),
  });
  const countsRange = resOf();
  await env.controller.getCounts(
    env.adminReq({ query: { from: "2026-02-01T00:00:00.000Z", to: "2026-02-28T23:59:59.999Z" } }),
    countsRange,
    nextFail,
  );
  assert.equal(countsRange.body.data.locks, 0, "from/to applies to locks count");
  const countsYear = resOf();
  await env.controller.getCounts(
    env.adminReq({ query: { releaseYear: "2030" } }),
    countsYear,
    nextFail,
  );
  assert.equal(countsYear.body.data.locks, 1);

  const countsInvalid = resOf();
  await env.controller.getCounts(env.adminReq({ query: { from: "junk" } }), countsInvalid, nextFail);
  assert.equal(countsInvalid.statusCode, 400);
});

// ── v9-13: visibility ثلاثة جماهير ──
test("exceptions: note visibility gates applicant and judge audiences, filters, legacy derivation and restore", async () => {
  const env = buildEnv();
  const make = async (reqOverrides) => {
    const res = resOf();
    await env.controller.createNote(env.adminReq(reqOverrides), res, nextFail);
    return res;
  };

  const applicantNote = await make({
    body: { targetType: "application", targetId: env.ids.applicationId, body: "للمتقدم", visibility: "applicant" },
  });
  assert.equal(applicantNote.statusCode, 201, JSON.stringify(applicantNote.body));
  assert.equal(applicantNote.body.data.visibility, "applicant");
  assert.equal(applicantNote.body.data.visibleToApplicant, true);

  const judgeNote = await make({
    body: { targetType: "evaluation", targetId: env.ids.evaluationId, body: "للمحكم", visibility: "judge" },
  });
  assert.equal(judgeNote.body.data.visibility, "judge");
  assert.equal(judgeNote.body.data.visibleToApplicant, false);
  assert.equal(judgeNote.body.judgeNotified, true, "judge audience notifies the judge by default");

  const internalNote = await make({
    body: { targetType: "judge", targetId: env.ids.judgeId, body: "داخلي فقط", visibility: "internal" },
  });
  assert.equal(internalNote.body.data.visibility, "internal");
  assert.equal(internalNote.body.judgeNotified, false, "internal notes never notify the judge by default");

  const invalid = await make({
    body: { targetType: "application", targetId: env.ids.applicationId, body: "x", visibility: "everyone" },
  });
  assert.equal(invalid.statusCode, 400);
  assert.equal(invalid.body.code, "INVALID_VISIBILITY");

  // اشتقاق التوافق القديم: مخفي من مدير نظام ← internal، ومن مشرف ← judge.
  const legacyAdmin = await make({
    body: { targetType: "evaluation", targetId: env.ids.evaluationId, body: "قديمة مخفية", visibleToApplicant: false },
  });
  assert.equal(legacyAdmin.body.data.visibility, "internal");
  const legacySupervisor = resOf();
  await env.controller.createNote(
    reqOf({
      user: { _id: env.ids.supervisorId, role: "supervisor" },
      body: { targetType: "judge", targetId: env.ids.judgeId, body: "مخفية عن المتقدم", visibleToApplicant: false },
    }),
    legacySupervisor,
    nextFail,
  );
  assert.equal(legacySupervisor.body.data.visibility, "judge");

  const applicantMine = resOf();
  await env.controller.listApplicantNotes(
    reqOf({ user: { _id: env.ids.applicantId, role: "applicant" } }),
    applicantMine,
    nextFail,
  );
  assert.deepEqual(applicantMine.body.data.map((n) => n.body), ["للمتقدم"]);

  const judgeMine = resOf();
  await env.controller.listJudgeNotes(
    reqOf({ user: { _id: env.ids.judgeId, role: "judge" } }),
    judgeMine,
    nextFail,
  );
  assert.deepEqual(judgeMine.body.data.map((n) => n.body).sort(), ["للمحكم", "مخفية عن المتقدم"]);

  const byVisibility = async (visibility) => {
    const res = resOf();
    await env.controller.listNotes(env.adminReq({ query: { visibility } }), res, nextFail);
    return res;
  };
  assert.equal((await byVisibility("applicant")).body.total, 1);
  assert.equal((await byVisibility("judge")).body.total, 2);
  assert.equal((await byVisibility("internal")).body.total, 2);
  const bogus = await byVisibility("bogus");
  assert.equal(bogus.statusCode, 400);

  // الاسترجاع: إعادة جمهور ملاحظة المحكم إلى applicant من سجل تدقيق.
  const judgeNoteId = judgeNote.body.data._id;
  const auditRow = await env.models.AuditLog.create({
    entityType: "note",
    entityId: judgeNoteId,
    field: "visibility",
    before: "applicant",
    after: "judge",
    actor: env.ids.adminId,
    actorRole: "admin",
    at: new Date(),
  });
  const restored = resOf();
  await env.controller.restoreHistory(
    env.adminReq({ params: { id: String(auditRow._id) }, body: {} }),
    restored,
    nextFail,
  );
  assert.equal(restored.statusCode, 200, JSON.stringify(restored.body));
  assert.equal(restored.body.data.visibility, "applicant");
  assert.equal(restored.body.data.visibleToApplicant, true);
  assert.equal(env.models.ApplicationNote._store.find((n) => String(n._id) === judgeNoteId).visibility, "applicant");

  // اشتقاق سكربت الهجرة نفسه مطابق.
  const { deriveVisibility } = require("../scripts/backfillApplicationNoteVisibility");
  assert.equal(deriveVisibility({ visibleToApplicant: true }, "admin"), "applicant");
  assert.equal(deriveVisibility({ visibleToApplicant: false }, "supervisor"), "judge");
  assert.equal(deriveVisibility({ visibleToApplicant: false }, "admin"), "internal");
  assert.equal(deriveVisibility({ visibility: "judge", visibleToApplicant: true }, "admin"), "judge");
});

// ── v9-2 زيادة: lastChangeReason/lastChangedAt على صفوف الأقفال من أحدث تدقيق ──
test("exceptions: lock rows carry lastChangeReason and lastChangedAt from the latest audit row", async () => {
  const env = buildEnv();
  const created = resOf();
  await env.controller.createLock(
    env.adminReq({
      body: {
        applicant: env.ids.applicantId,
        prize: env.ids.prize1,
        sector: env.ids.sector1,
        startYear: 2025,
        releaseYear: 2030,
        reason: "قرار لجنة",
      },
    }),
    created,
    nextFail,
  );
  assert.equal(created.statusCode, 201, JSON.stringify(created.body));
  assert.equal(created.body.data.lastChangeReason, "قرار لجنة");
  assert.ok(created.body.data.lastChangedAt, "creation audit counts as latest change");

  const lockId = created.body.data._id;
  const updated = resOf();
  await env.controller.updateLock(
    env.adminReq({ params: { id: lockId }, body: { releaseYear: 2032, reason: "تمديد استثنائي" } }),
    updated,
    nextFail,
  );
  assert.equal(updated.body.data.lastChangeReason, "تمديد استثنائي");

  const listed = resOf();
  await env.controller.listLocks(env.adminReq({ query: {} }), listed, nextFail);
  assert.equal(listed.body.data[0].lastChangeReason, "تمديد استثنائي");
  assert.ok(listed.body.data[0].lastChangedAt);

  // أحدث حركة بلا سبب تُخفي العمود (null) ولا تعود لسبب أقدم.
  const silent = resOf();
  await env.controller.updateLock(
    env.adminReq({ params: { id: lockId }, body: { releaseYear: 2033 } }),
    silent,
    nextFail,
  );
  assert.equal(silent.body.data.lastChangeReason, null);

  // قفل مزروع مباشرة بلا أي سجل تدقيق: الحقلان null.
  env.models.ExceptionLock._store.push({
    _id: oid(), userId: env.ids.applicantId, prizeId: env.ids.prize2, sectorId: env.ids.sector2, origin: "exception",
    startYear: 2020, releaseYear: 2025, active: true,
    createdAt: new Date(), updatedAt: new Date(),
  });
  const listed2 = resOf();
  await env.controller.listLocks(env.adminReq({ query: { active: "all" } }), listed2, nextFail);
  const seeded = listed2.body.data.find((l) => l.prize._id === env.ids.prize2);
  assert.equal(seeded.lastChangeReason, null);
  assert.equal(seeded.lastChangedAt, null);
});

// ── judge filter + counts byState + grouped history movements ──
test("exceptions: listEvaluations filters by judge, getCounts returns byState, history groups movements", async () => {
  const env = buildEnv();
  const byJudge = resOf();
  await env.controller.listEvaluations(
    env.adminReq({ query: { judge: env.ids.judgeId } }),
    byJudge,
    nextFail,
  );
  assert.equal(byJudge.body.total, 1);
  const otherJudge = resOf();
  await env.controller.listEvaluations(
    env.adminReq({ query: { judge: oid() } }),
    otherJudge,
    nextFail,
  );
  assert.equal(otherJudge.body.total, 0);

  const counts = resOf();
  await env.controller.getCounts(env.adminReq({ query: {} }), counts, nextFail);
  assert.equal(counts.statusCode, 200);
  assert.equal(counts.body.data.byState.evaluations.total, 1);
  assert.equal(counts.body.data.byState.evaluations.finished, 1);
  assert.equal(counts.body.data.byState.applications.total, 1);
  assert.equal(counts.body.data.byState.notes.total, 0);
  assert.equal(counts.body.data.byState.locks.total, 0);

  // حركتان متميزتان على التحكيم: تعديل درجة + ملاحظة على التحكيم نفسه.
  await env.controller.updateEvaluation(
    env.adminReq({
      params: { id: env.ids.evaluationId },
      body: { evaluation: { scipScore: { hindexScore: 12 } }, reason: "تصحيح درجة" },
    }),
    resOf(),
    nextFail,
  );
  const noteRes = resOf();
  await env.controller.createNote(
    env.adminReq({
      body: { targetType: "evaluation", targetId: env.ids.evaluationId, body: "ملاحظة على التحكيم" },
    }),
    noteRes,
    nextFail,
  );
  assert.equal(noteRes.statusCode, 201);

  const history = resOf();
  await env.controller.getHistory(
    env.adminReq({ params: { entityType: "evaluation", entityId: env.ids.evaluationId } }),
    history,
    nextFail,
  );
  assert.equal(history.statusCode, 200, JSON.stringify(history.body));
  assert.ok(Array.isArray(history.body.movements) && history.body.movements.length >= 2);
  const noteMovement = history.body.movements.find((m) => m.reason === "ملاحظة على التحكيم");
  assert.ok(noteMovement, "note added to the record appears in its history with the note text as reason");
  assert.ok(noteMovement.changes.some((c) => c.field === "note"));

  const scoreMovement = history.body.movements.find((m) => m.reason === "تصحيح درجة");
  assert.ok(scoreMovement);
  const scoreChange = scoreMovement.changes.find((c) => c.field === "evaluation.scipScore.hindexScore");
  assert.ok(scoreChange, "field-level change row keeps the item field");
  assert.equal(scoreChange.from, 10);
  assert.equal(scoreChange.to, 12);
  assert.equal(typeof scoreChange.fieldLabel, "string");
});

// ── updateNote/deleteNote: diff على مستوى الحقل + أرشفة ──
test("exceptions: updateNote audits field changes and deleteNote archives the note", async () => {
  const env = buildEnv();
  const created = resOf();
  await env.controller.createNote(
    env.adminReq({
      body: {
        targetType: "application",
        targetId: env.ids.applicationId,
        body: "نص أول",
        visibility: "applicant_and_admin",
        notifyApplicant: false,
      },
    }),
    created,
    nextFail,
  );
  assert.equal(created.statusCode, 201, JSON.stringify(created.body));
  assert.equal(created.body.data.visibility, "applicant", "applicant_and_admin normalizes to applicant");
  assert.equal(created.body.data.status, "active");
  const noteId = created.body.data._id;

  const updated = resOf();
  await env.controller.updateNote(
    env.adminReq({
      params: { id: noteId },
      body: { body: "نص معدّل", visibility: "admin_only", notifyApplicant: true, reason: "تعديل الملاحظة" },
    }),
    updated,
    nextFail,
  );
  assert.equal(updated.statusCode, 200, JSON.stringify(updated.body));
  assert.equal(updated.body.data.body, "نص معدّل");
  assert.equal(updated.body.data.visibility, "internal", "admin_only normalizes to internal");
  assert.equal(updated.body.data.visibleToApplicant, false);
  assert.equal(updated.body.data.notifyApplicant, true);
  const noteAudits = env.models.AuditLog._store.filter(
    (a) => a.entityType === "note" && String(a.entityId) === noteId && a.reason === "تعديل الملاحظة",
  );
  assert.deepEqual(
    noteAudits.map((a) => a.field).sort(),
    ["body", "notifyApplicant", "visibility", "visibleToApplicant"],
  );

  const deleted = resOf();
  await env.controller.deleteNote(
    env.adminReq({ params: { id: noteId }, body: { reason: "حذف الملاحظة" } }),
    deleted,
    nextFail,
  );
  assert.equal(deleted.statusCode, 200, JSON.stringify(deleted.body));
  assert.equal(deleted.body.data.status, "archived");

  const activeList = resOf();
  await env.controller.listNotes(env.adminReq({ query: {} }), activeList, nextFail);
  assert.equal(activeList.body.total, 0, "archived notes are excluded by default");
  const archivedList = resOf();
  await env.controller.listNotes(env.adminReq({ query: { status: "archived" } }), archivedList, nextFail);
  assert.equal(archivedList.body.total, 1);

  // بحث باسم صاحب السجل (المتقدم) يجد ملاحظات طلباته.
  const byOwner = resOf();
  await env.controller.listNotes(
    env.adminReq({ query: { search: "متقدم اختبار", status: "archived" } }),
    byOwner,
    nextFail,
  );
  assert.equal(byOwner.body.total, 1);
});
