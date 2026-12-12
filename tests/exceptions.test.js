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

// ── نموذج قفل وهمي لاختبارات الأهلية ──
const lockModelWith = (locks) => {
  const store = locks;
  return {
    _store: store,
    findOne: (filter) => ({
      lean: async () => store.find((row) => matches(row, filter)) || null,
    }),
  };
};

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
  const ExceptionLockModel = lockModelWith([
    {
      _id: oid(),
      applicant,
      prize,
      sector,
      startYear: 2025,
      releaseYear: 2030,
      openedEarlyFrom: null,
      active: true,
    },
  ]);

  const blocked = await checkApplicantEligibility(applicant, {
    at: new Date("2027-06-01T12:00:00Z"),
    prizeId: prize,
    sectorId: sector,
    ParticipationModel: noParticipation,
    ExceptionLockModel,
  });
  assert.equal(blocked.eligible, false);
  assert.equal(blocked.nextEligibleYear, 2030);
  assert.equal(blocked.currentYear, 2027);

  const otherPrizeResult = await checkApplicantEligibility(applicant, {
    at: new Date("2027-06-01T12:00:00Z"),
    prizeId: otherPrize,
    sectorId: sector,
    ParticipationModel: noParticipation,
    ExceptionLockModel,
  });
  assert.equal(otherPrizeResult.eligible, true, "lock must not block another prize");

  const otherSectorResult = await checkApplicantEligibility(applicant, {
    at: new Date("2027-06-01T12:00:00Z"),
    prizeId: prize,
    sectorId: otherSector,
    ParticipationModel: noParticipation,
    ExceptionLockModel,
  });
  assert.equal(otherSectorResult.eligible, true, "lock must not block another sector");
});

test("exceptions: openedEarlyFrom in the past allows while the lock row still exists", async () => {
  const { checkApplicantEligibility } = require("../services/eligibilityService");
  const applicant = oid();
  const prize = oid();
  const sector = oid();
  const ExceptionLockModel = lockModelWith([
    {
      _id: oid(),
      applicant,
      prize,
      sector,
      startYear: 2025,
      releaseYear: 2030,
      openedEarlyFrom: new Date("2026-01-01T00:00:00Z"),
      active: true,
    },
  ]);
  const result = await checkApplicantEligibility(applicant, {
    at: new Date("2027-06-01T12:00:00Z"),
    prizeId: prize,
    sectorId: sector,
    ParticipationModel: noParticipation,
    ExceptionLockModel,
  });
  assert.equal(result.eligible, true);
  assert.equal(result.reason, "LOCK_OPENED_EARLY");
  assert.equal(ExceptionLockModel._store.length, 1, "lock row still exists");
  assert.equal(ExceptionLockModel._store[0].active, true);
});

test("exceptions: deleting the lock frees the sub-award on the next eligibility call", async () => {
  const { checkApplicantEligibility } = require("../services/eligibilityService");
  const applicant = oid();
  const prize = oid();
  const sector = oid();
  const ExceptionLockModel = lockModelWith([
    {
      _id: oid(),
      applicant,
      prize,
      sector,
      startYear: 2025,
      releaseYear: 2035,
      openedEarlyFrom: null,
      active: false,
    },
  ]);
  const result = await checkApplicantEligibility(applicant, {
    at: new Date("2027-06-01T12:00:00Z"),
    prizeId: prize,
    sectorId: sector,
    ParticipationModel: noParticipation,
    ExceptionLockModel,
  });
  assert.equal(result.eligible, true);
});

test("exceptions: scientific publishing is never blocked by an exception lock", async () => {
  const { checkApplicantEligibility, SCIENTIFIC_PUBLISHING_TITLE } = require("../services/eligibilityService");
  const applicant = oid();
  const prize = oid();
  const sector = oid();
  const ExceptionLockModel = lockModelWith([
    {
      _id: oid(),
      applicant,
      prize,
      sector,
      startYear: 2025,
      releaseYear: 2035,
      openedEarlyFrom: null,
      active: true,
    },
  ]);
  const result = await checkApplicantEligibility(applicant, {
    at: new Date("2027-06-01T12:00:00Z"),
    prizeId: prize,
    sectorId: sector,
    prizeTitle: SCIENTIFIC_PUBLISHING_TITLE,
    ParticipationModel: noParticipation,
    ExceptionLockModel,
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
  const ExceptionLock = makeFakeModel([]);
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
    ExceptionLock,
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
    models: { User, Prize, Category, Award, ExceptionLock, AuditLog, ApplicationNote, Evaluation, Application },
    adminReq: (overrides = {}) =>
      reqOf({ user: { _id: adminId, role: "admin" }, ...overrides }),
  };
};

// ── 4: قفل ثانٍ نشط على الثلاثية نفسها = 409 ──
test("exceptions: a second active lock on the same (applicant, prize, sector) returns 409", async () => {
  const env = buildEnv();
  const body = {
    applicant: env.ids.applicantId,
    prize: env.ids.prize1,
    sector: env.ids.sector1,
    startYear: 2025,
    releaseYear: 2030,
    reason: "قرار لجنة",
  };
  const first = resOf();
  await env.controller.createLock(env.adminReq({ body }), first, nextFail);
  assert.equal(first.statusCode, 201);

  const second = resOf();
  await env.controller.createLock(env.adminReq({ body }), second, nextFail);
  assert.equal(second.statusCode, 409);
  assert.equal(second.body.code, "LOCK_ALREADY_EXISTS");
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
    (a) => a.entityType === "lock" && a.field === "releaseYear",
  );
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

test("exceptions: notifyApplicant sends exactly one notification and one email", async () => {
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
        notifyApplicant: false,
      },
    }),
    res2,
    nextFail,
  );
  assert.equal(res2.statusCode, 201);
  assert.equal(env.sent.notifications.length, 1, "no second notification");
  assert.equal(env.sent.emails.length, 1, "no second email");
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
      "/locks",
      "/evaluations",
      "/notes",
      "/counts",
      "/history?entityType=lock",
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
