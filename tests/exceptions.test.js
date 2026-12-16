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
  // محاكاة CastError الحقيقي: معرّف مركّب (فيه "__") في موضع ObjectId يرمي كما يفعل Mongoose
  const castError = (value, path) => {
    const err = new Error(`Cast to ObjectId failed for value "${value}" at path "${path}"`);
    err.name = "CastError";
    return err;
  };
  const castCheckFilter = (filter = {}) => {
    for (const key of ["_id", "targetId", "entityId"]) {
      const v = filter[key];
      if (typeof v === "string" && v.includes("__")) throw castError(v, key);
    }
  };
  const model = {
    _store: store,
    find: (filter = {}) =>
      queryOf(() => {
        castCheckFilter(filter);
        return store.filter((row) => matches(row, filter));
      }),
    findOne: (filter = {}) =>
      queryOf(() => {
        castCheckFilter(filter);
        return store.find((row) => matches(row, filter)) || null;
      }),
    findById: (id) =>
      queryOf(() => {
        if (typeof id === "string" && id.includes("__")) throw castError(id, "_id");
        return store.find((row) => String(row._id) === String(id)) || null;
      }),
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
  lastParticipationYear: 2025,
  nextEligibleYear: 2030,
  origin: "exception",
  active: true,
  ...overrides,
});

const noParticipation = {
  findOne: () => ({ sort: () => ({ lean: async () => null }) }),
};

// ── 1+2+3: القفل يغلب الحساب على نطاقه فقط، والفتح المبكر، والحذف ──
test("exceptions: an active lock blocks its own sub-award until nextEligibleYear only", async () => {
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

test("exceptions: a nextEligibleYear already reached allows while the row still exists", async () => {
  const { checkApplicantEligibility } = require("../services/eligibilityService");
  const applicant = oid();
  const prize = oid();
  const sector = oid();
  const EligibilityModel = lockModelWith([
    eligibilityRow({
      userId: applicant,
      prizeId: prize,
      sectorId: sector,
      nextEligibleYear: 2026,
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
  assert.equal(result.reason, "LOCK_RELEASED");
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
      nextEligibleYear: 2035,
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
      nextEligibleYear: 2035,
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
    { _id: sector1, title: "العلوم (علوم اساسية وهندسية - علوم زراعية وبيطرية - علوم طبية)", type: prize1 },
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
    lastParticipationYear: 2025,
    nextEligibleYear: 2030,
    reason: "قرار لجنة",
  };
  const first = resOf();
  await env.controller.createEligibility(env.adminReq({ body }), first, nextFail);
  assert.equal(first.statusCode, 201, JSON.stringify(first.body));
  assert.equal(first.body.data.origin, "exception");
  assert.equal(first.body.data.userId._id, env.ids.applicantId);
  assert.equal(first.body.data.prizeId._id, env.ids.prize1);

  const second = resOf();
  await env.controller.createEligibility(env.adminReq({ body }), second, nextFail);
  assert.equal(second.statusCode, 409);
  assert.equal(second.body.code, "ELIGIBILITY_ALREADY_EXISTS");

  // الأسماء البديلة (applicant/prize/sector) مقبولة أيضًا بنفس المستند ونفس الـ409.
  const duplicate = resOf();
  await env.controller.createEligibility(
    env.adminReq({
      body: {
        applicant: env.ids.applicantId,
        prize: env.ids.prize1,
        sector: env.ids.sector1,
        lastParticipationYear: 2025,
        nextEligibleYear: 2030,
      },
    }),
    duplicate,
    nextFail,
  );
  assert.equal(duplicate.statusCode, 409);
  assert.equal(duplicate.body.code, "ELIGIBILITY_ALREADY_EXISTS");
  assert.equal(env.models.ApplicantEligibility._store.length, 1);
});

test("exceptions: creating a lock on scientific publishing is refused (400)", async () => {
  const env = buildEnv();
  // قطاع متصل بالجائزة العلمية حتى لا يسبق فحص القطاع فحصَ النوع
  env.models.Category.create({ title: "العلوم (علوم اساسية وهندسية - علوم زراعية وبيطرية - علوم طبية)", type: env.ids.scientificPrize }).then(() => {});
  const sectorRow = env.models.Category._store.find((s) => s.type === env.ids.scientificPrize);
  const res = resOf();
  await env.controller.createEligibility(
    env.adminReq({
      body: {
        applicant: env.ids.applicantId,
        prize: env.ids.scientificPrize,
        sector: sectorRow ? sectorRow._id : env.ids.sector1,
        lastParticipationYear: 2025,
        nextEligibleYear: 2030,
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

// رجوعي: _id مستند Mongoose الحقيقي كائن ObjectId لا نص — فحص الوجود يجب أن يراه موجودًا
// وإلا حاول الحفظ إنشاء مستند ثانٍ فيضرب فهرس (application, judgeId) الفريد (11000).
test("exceptions: editing scores of a real document (ObjectId _id) updates it instead of creating a duplicate", async () => {
  const env = buildEnv();
  const realId = new mongoose.Types.ObjectId();
  env.models.Evaluation._store[0]._id = realId;
  const res = resOf();
  await env.controller.updateEvaluation(
    env.adminReq({
      params: { id: String(realId) },
      body: { reason: "تصحيح درجة", evaluation: { scipScore: { hindexScore: 18 } } },
    }),
    res,
    nextFail,
  );
  assert.equal(res.statusCode, 200, JSON.stringify(res.body));
  assert.equal(env.models.Evaluation._store.length, 1, "no duplicate document created");
  assert.equal(env.models.Evaluation._store[0].evaluation.scipScore.hindexScore, 18);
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
  await env.controller.createEligibility(
    env.adminReq({
      body: {
        applicant: env.ids.applicantId,
        prize: env.ids.prize1,
        sector: env.ids.sector1,
        lastParticipationYear: 2025,
        nextEligibleYear: 2030,
      },
    }),
    createRes,
    nextFail,
  );
  const lockId = createRes.body.data._id;
  const updRes = resOf();
  await env.controller.updateEligibility(
    env.adminReq({ params: { id: lockId }, body: { nextEligibleYear: 2032 } }),
    updRes,
    nextFail,
  );
  assert.equal(updRes.statusCode, 200);
  const delRes = resOf();
  await env.controller.updateEligibility(env.adminReq({ params: { id: lockId }, body: { active: false } }), delRes, nextFail);
  assert.equal(delRes.statusCode, 200);

  const audit = env.models.AuditLog._store.find(
    (a) => a.entityType === "eligibility" && a.field === "nextEligibleYear",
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
  assert.equal(env.models.ExceptionLock._store[0].nextEligibleYear, 2032);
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
      "/evaluations",
      "/notes",
      "/counts",
      "/history?entityType=lock",
      "/history?entityType=eligibility",
      `/eligibility/${oid()}/history`,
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
    const anon = await fetch(`${base}/eligibility`);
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
  assert.equal(byField.status.fieldLabel, "الحالة");
  assert.equal(byField.grievanceReason.fieldLabel, "سبب التظلم");
});

test("audit writer: every row keeps a field name, including research fields", async () => {
  const { createAuditWriter } = require("../utils/auditWriter");
  const AuditLog = makeFakeModel([]);
  const writer = createAuditWriter({ AuditLog });
  await writer({ user: { _id: oid(), role: "admin" } }, [
    {
      entityType: "evaluation",
      entityId: oid(),
      field: "evaluation.researchScores.65a100000000000000000000.researchScore",
      before: 1,
      after: 2,
    },
    {
      entityType: "application",
      entityId: oid(),
      field: "grievanceReason",
      label: "سبب التظلم",
      before: null,
      after: "سبب",
    },
    { entityType: "note", entityId: oid(), field: "someWeirdField", before: null, after: 1 },
  ]);
  assert.equal(AuditLog._store[0].fieldLabel, "درجة البحث");
  assert.equal(AuditLog._store[1].fieldLabel, "سبب التظلم");
  assert.equal(AuditLog._store[2].fieldLabel, "someWeirdField");
  assert.ok(AuditLog._store.every((row) => typeof row.fieldLabel === "string" && row.fieldLabel.length > 0));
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
  env.models.Category._store.push({ _id: sciSectorId, title: "العلوم (علوم اساسية وهندسية - علوم زراعية وبيطرية - علوم طبية)", type: env.ids.scientificPrize });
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
  await env.controller.listEligibilityCandidates(env.adminReq({ query: { q: "متقدم" } }), res, nextFail);
  assert.equal(res.statusCode, 200, JSON.stringify(res.body));
  assert.equal(res.body.total, 1);
  const candidate = res.body.data[0];
  assert.equal(candidate.applicant.fullName, "متقدم اختبار");
  assert.equal(candidate.applicant.email, "app@svu.edu.eg");
  assert.equal(candidate.prize.title, "جائزة الجامعة التقديرية");
  assert.equal(candidate.sector.title, "العلوم (علوم اساسية وهندسية - علوم زراعية وبيطرية - علوم طبية)");
  assert.equal(candidate.lastParticipationYear, 2024);
  assert.equal(candidate.nextEligibleYear, 2029);
  assert.equal(candidate.lastParticipationYear, 2024);
  assert.equal(candidate.lastParticipation.referenceCode, "AGA-0001");
  assert.equal(candidate.applicationId, env.ids.applicationId);

  const byEmail = resOf();
  await env.controller.listEligibilityCandidates(env.adminReq({ query: { q: "app@svu" } }), byEmail, nextFail);
  assert.equal(byEmail.body.total, 1);

  const noMatch = resOf();
  await env.controller.listEligibilityCandidates(env.adminReq({ query: { q: "غير موجود إطلاقًا" } }), noMatch, nextFail);
  assert.equal(noMatch.body.total, 0);

  // بعد قفل الثلاثية نفسها يخرج المرشح من القائمة.
  const lockRes = resOf();
  await env.controller.createEligibility(
    env.adminReq({
      body: {
        applicant: env.ids.applicantId,
        prize: env.ids.prize1,
        sector: env.ids.sector1,
        lastParticipationYear: 2024,
        nextEligibleYear: 2029,
      },
    }),
    lockRes,
    nextFail,
  );
  assert.equal(lockRes.statusCode, 201, JSON.stringify(lockRes.body));
  const afterLock = resOf();
  await env.controller.listEligibilityCandidates(env.adminReq({ query: {} }), afterLock, nextFail);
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
      lastParticipationYear: 2020, nextEligibleYear: 2025, active: true,
      createdAt: new Date("2026-01-10T00:00:00Z"), updatedAt: new Date("2026-01-10T00:00:00Z"),
    },
    {
      _id: oid(), userId: env.ids.applicantId, prizeId: env.ids.prize2, sectorId: env.ids.sector2, origin: "exception",
      lastParticipationYear: 2020, nextEligibleYear: 2025, active: true,
      createdAt: new Date("2025-06-10T00:00:00Z"), updatedAt: new Date("2026-01-20T00:00:00Z"),
    },
  );
  const locksJan = resOf();
  await env.controller.listEligibility(env.adminReq({ query: jan }), locksJan, nextFail);
  assert.equal(locksJan.body.total, 1, "from/to filters on createdAt only");
  const locksFeb = resOf();
  await env.controller.listEligibility(env.adminReq({ query: feb }), locksFeb, nextFail);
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
  // التحكيم منتهٍ هنا، فالسبب إجباري مع تغيير الحكم (القاعدة الجديدة).
  const alias = resOf();
  await env.controller.updateEvaluation(
    env.adminReq({
      params: { id: env.ids.evaluationId },
      body: { statusOfJudgment: "مرفوض", reason: "حكم مرفوض استثنائيًا" },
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

// ── 5: الحقول القديمة تُتجاهل بهدوء؛ سنة الإفراج وحدها تُحفظ وتُسرّد ──
test("exceptions: superseded year fields are ignored; nextEligibleYear is stored and serialized", async () => {
  const env = buildEnv();
  const created = resOf();
  await env.controller.createEligibility(
    env.adminReq({
      body: {
        userId: env.ids.applicantId,
        prizeId: env.ids.prize1,
        sectorId: env.ids.sector1,
        nextEligibleYear: 2030,
        lastParticipationYear: 2025,
        reason: "قرار لجنة",
      },
    }),
    created,
    nextFail,
  );
  assert.equal(created.statusCode, 201, JSON.stringify(created.body));
  assert.equal(created.body.data.nextEligibleYear, 2030);
  assert.equal(created.body.data.lastParticipationYear, 2025);
  assert.equal(created.body.data.origin, "exception");
  assert.equal(created.body.data.hasEdits, false, "a fresh doc has no edits");

  const updated = resOf();
  await env.controller.updateEligibility(
    env.adminReq({
      params: { id: created.body.data._id },
      body: { nextEligibleYear: 2032 },
    }),
    updated,
    nextFail,
  );
  assert.equal(updated.statusCode, 200, JSON.stringify(updated.body));
  assert.equal(updated.body.changes, 1, "nextEligibleYear changed on the same doc");
  assert.equal(String(updated.body.data._id), String(created.body.data._id), "same _id");
  assert.equal(env.models.ExceptionLock._store.length, 1, "edit creates no new doc");
  assert.equal(env.models.ExceptionLock._store[0].nextEligibleYear, 2032);
  assert.equal(updated.body.data.hasEdits, true, "a year edit is an edit");
});

// ── قفل نشط واحد لكل ثلاثية مهما اختلفت الفترة (§2)؛ بعد الحذف الناعم يُسمح بمستند جديد ──
test("exceptions: one active eligibility per (user, prize, sector) regardless of period", async () => {
  const env = buildEnv();
  const bodyFor = (nextEligibleYear) => ({
    userId: env.ids.applicantId,
    prizeId: env.ids.prize1,
    sectorId: env.ids.sector1,
    lastParticipationYear: 2025,
    nextEligibleYear,
  });
  const first = resOf();
  await env.controller.createEligibility(env.adminReq({ body: bodyFor(2030) }), first, nextFail);
  assert.equal(first.statusCode, 201, JSON.stringify(first.body));

  const otherYear = resOf();
  await env.controller.createEligibility(env.adminReq({ body: bodyFor(2035) }), otherYear, nextFail);
  assert.equal(otherYear.statusCode, 409, "same trio, different nextEligibleYear is refused while one is active");
  assert.equal(otherYear.body.code, "ELIGIBILITY_ALREADY_EXISTS");
  assert.equal(env.models.ExceptionLock._store.length, 1);

  const sameYear = resOf();
  await env.controller.createEligibility(env.adminReq({ body: bodyFor(2030) }), sameYear, nextFail);
  assert.equal(sameYear.statusCode, 409);
  assert.equal(sameYear.body.code, "ELIGIBILITY_ALREADY_EXISTS");

  // حذف ناعم (active:false) على نفس المستند، ثم إنشاء جديد مسموح
  const delRes = resOf();
  await env.controller.updateEligibility(
    env.adminReq({ params: { id: first.body.data._id }, body: { active: false } }),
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
  assert.equal(env.models.ExceptionLock._store[1].nextEligibleYear, 2035);
});

// ── v9-6+7: فلاتر وباجينيشن الطلبات، وفلترا سنة القفل في الأقفال ──
test("exceptions: listApplications supports prize/sector/status and paging; listLocks supports nextEligibleYear/lastParticipationYear", async () => {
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
      lastParticipationYear: 2020, nextEligibleYear: 2030, active: true,
      createdAt: new Date("2026-01-01T00:00:00Z"), updatedAt: new Date("2026-01-01T00:00:00Z"),
    },
    {
      _id: oid(), userId: env.ids.applicantId, prizeId: env.ids.prize2, sectorId: env.ids.sector2, origin: "exception",
      lastParticipationYear: 2024, nextEligibleYear: 2035, active: true,
      createdAt: new Date("2026-01-02T00:00:00Z"), updatedAt: new Date("2026-01-02T00:00:00Z"),
    },
  );
  const byRelease = resOf();
  await env.controller.listEligibility(env.adminReq({ query: { year: "2035" } }), byRelease, nextFail);
  assert.equal(byRelease.body.total, 1);
  assert.equal(byRelease.body.data[0].nextEligibleYear, 2035);
  const byStart = resOf();
  await env.controller.listEligibility(env.adminReq({ query: { year: "2030" } }), byStart, nextFail);
  assert.equal(byStart.body.total, 1);
  assert.equal(byStart.body.data[0].lastParticipationYear, 2020);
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
  assert.equal(counts.body.data.eligibility, 0);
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
    lastParticipationYear: 2020, nextEligibleYear: 2030, active: true,
    createdAt: new Date("2026-01-10T00:00:00Z"), updatedAt: new Date("2026-01-10T00:00:00Z"),
  });
  const countsRange = resOf();
  await env.controller.getCounts(
    env.adminReq({ query: { from: "2026-02-01T00:00:00.000Z", to: "2026-02-28T23:59:59.999Z" } }),
    countsRange,
    nextFail,
  );
  assert.equal(countsRange.body.data.eligibility, 0, "from/to applies to locks count");
  const countsYear = resOf();
  await env.controller.getCounts(
    env.adminReq({ query: { nextEligibleYear: "2030" } }),
    countsYear,
    nextFail,
  );
  assert.equal(countsYear.body.data.eligibility, 1);

  const countsInvalid = resOf();
  await env.controller.getCounts(env.adminReq({ query: { from: "junk" } }), countsInvalid, nextFail);
  assert.equal(countsInvalid.statusCode, 400);
});

// ── v9-13: visibility ثلاثة جماهير ──
test("exceptions: note visibility gates applicant and judge audiences, filters, derived visibility and restore", async () => {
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

  // اشتقاق التوافق القديم: مخفي من مدير نظام أو مشرف ← internal.
  const derivedAdmin = await make({
    body: { targetType: "evaluation", targetId: env.ids.evaluationId, body: "قديمة مخفية", visibleToApplicant: false },
  });
  assert.equal(derivedAdmin.body.data.visibility, "internal");
  const derivedSupervisor = resOf();
  await env.controller.createNote(
    reqOf({
      user: { _id: env.ids.supervisorId, role: "supervisor" },
      body: { targetType: "judge", targetId: env.ids.judgeId, body: "مخفية عن المتقدم", visibleToApplicant: false },
    }),
    derivedSupervisor,
    nextFail,
  );
  assert.equal(derivedSupervisor.body.data.visibility, "internal");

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
  assert.deepEqual(judgeMine.body.data.map((n) => n.body).sort(), ["للمحكم"]);

  const byVisibility = async (visibility) => {
    const res = resOf();
    await env.controller.listNotes(env.adminReq({ query: { visibility } }), res, nextFail);
    return res;
  };
  assert.equal((await byVisibility("applicant")).body.total, 1);
  assert.equal((await byVisibility("judge")).body.total, 1);
  assert.equal((await byVisibility("internal")).body.total, 3);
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

});

// ── v9-2 زيادة: lastChangeReason/lastChangedAt على صفوف الأقفال من أحدث تدقيق ──
test("exceptions: lock rows carry lastChangeReason and lastChangedAt from the latest audit row", async () => {
  const env = buildEnv();
  const created = resOf();
  await env.controller.createEligibility(
    env.adminReq({
      body: {
        applicant: env.ids.applicantId,
        prize: env.ids.prize1,
        sector: env.ids.sector1,
        lastParticipationYear: 2025,
        nextEligibleYear: 2030,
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
  await env.controller.updateEligibility(
    env.adminReq({ params: { id: lockId }, body: { nextEligibleYear: 2032, reason: "تمديد استثنائي" } }),
    updated,
    nextFail,
  );
  assert.equal(updated.body.data.lastChangeReason, "تمديد استثنائي");

  const listed = resOf();
  await env.controller.listEligibility(env.adminReq({ query: {} }), listed, nextFail);
  assert.equal(listed.body.data[0].lastChangeReason, "تمديد استثنائي");
  assert.ok(listed.body.data[0].lastChangedAt);

  // أحدث حركة بلا سبب تُخفي العمود (null) ولا تعود لسبب أقدم.
  const silent = resOf();
  await env.controller.updateEligibility(
    env.adminReq({ params: { id: lockId }, body: { nextEligibleYear: 2033 } }),
    silent,
    nextFail,
  );
  assert.equal(silent.body.data.lastChangeReason, null);

  // قفل مزروع مباشرة بلا أي سجل تدقيق: الحقلان null.
  env.models.ExceptionLock._store.push({
    _id: oid(), userId: env.ids.applicantId, prizeId: env.ids.prize2, sectorId: env.ids.sector2, origin: "exception",
    lastParticipationYear: 2020, nextEligibleYear: 2025, active: true,
    createdAt: new Date(), updatedAt: new Date(),
  });
  const listed2 = resOf();
  await env.controller.listEligibility(env.adminReq({ query: { active: "all" } }), listed2, nextFail);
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
  assert.equal(counts.body.data.byState.eligibility.total, 0);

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

// ── السبب اختياري: الحفظ على التحكيم المنتهي/المقفول يتم بدونه، ويُحفَظ في السجل إن كُتب ──
test("exceptions: finished evaluation saves without a reason, and with one", async () => {
  const env = buildEnv();
  const auditCountBefore = env.models.AuditLog._store.length;
  const noReason = resOf();
  await env.controller.updateEvaluation(
    env.adminReq({
      params: { id: env.ids.evaluationId },
      body: { evaluation: { scipScore: { hindexScore: 12 } } },
    }),
    noReason,
    nextFail,
  );
  assert.equal(noReason.statusCode, 200, JSON.stringify(noReason.body));
  assert.ok(noReason.body.changes > 0);
  assert.equal(env.models.Evaluation._store[0].evaluation.scipScore.hindexScore, 12, "saved without reason");
  assert.ok(env.models.AuditLog._store.length > auditCountBefore, "audit written without reason");

  const withReason = resOf();
  await env.controller.updateEvaluation(
    env.adminReq({
      params: { id: env.ids.evaluationId },
      body: { evaluation: { scipScore: { hindexScore: 13 } }, reason: "تصحيح استثنائي" },
    }),
    withReason,
    nextFail,
  );
  assert.equal(withReason.statusCode, 200, JSON.stringify(withReason.body));
  assert.ok(withReason.body.changes > 0);
  assert.equal(env.models.Evaluation._store[0].evaluation.scipScore.hindexScore, 13);
  assert.equal(withReason.body.data.judgingStatus, "finished");
  assert.equal(typeof withReason.body.data.statusOfJudgment, "string");
});

test("exceptions: status/verdict change saves without a reason while started, scores alone do not", async () => {
  const env = buildEnv();
  env.models.Application._store[0].judgeProgress[0].status = "started";
  env.models.Evaluation._store[0].lockedByJudgeAt = null;

  const verdictNoReason = resOf();
  await env.controller.updateEvaluation(
    env.adminReq({
      params: { id: env.ids.evaluationId },
      body: { evaluation: {}, verdict: "مقبول" },
    }),
    verdictNoReason,
    nextFail,
  );
  assert.equal(verdictNoReason.statusCode, 200, JSON.stringify(verdictNoReason.body));
  assert.equal(env.models.Evaluation._store[0].statusOfJudgment, "مقبول", "verdict saved without reason");

  const statusNoReason = resOf();
  await env.controller.updateEvaluation(
    env.adminReq({
      params: { id: env.ids.evaluationId },
      body: { evaluation: {}, judgingStatus: "finished" },
    }),
    statusNoReason,
    nextFail,
  );
  assert.equal(statusNoReason.statusCode, 200, JSON.stringify(statusNoReason.body));
  assert.equal(env.models.Application._store[0].judgeProgress[0].status, "finished", "status saved without reason");

  const scoresOnly = resOf();
  await env.controller.updateEvaluation(
    env.adminReq({
      params: { id: env.ids.evaluationId },
      body: { evaluation: { scipScore: { hindexScore: 15 } } },
    }),
    scoresOnly,
    nextFail,
  );
  assert.equal(scoresOnly.statusCode, 200, JSON.stringify(scoresOnly.body));
  assert.equal(env.models.Evaluation._store[0].evaluation.scipScore.hindexScore, 15);
});

// ── تعيين محكّم بلا مستند تقييم: يظهر في القائمة، وتفاصيله فارغة، وأول حفظ ينشئ المستند ──
test("exceptions: judge assignment without evaluation is listed, opens empty, and first save creates the document", async () => {
  const env = buildEnv();
  env.models.Evaluation._store.length = 0;
  env.models.Application._store[0].judgeProgress[0].status = "not_started";

  const listed = resOf();
  await env.controller.listEvaluations(env.adminReq({ query: {} }), listed, nextFail);
  assert.equal(listed.statusCode, 200, JSON.stringify(listed.body));
  assert.equal(listed.body.total, 1);
  const compositeId = `${env.ids.applicationId}__${env.ids.judgeId}`;
  assert.equal(listed.body.data[0].evaluationId, compositeId);
  assert.equal(listed.body.data[0].judgingStatus, "not_started");
  assert.equal(listed.body.data[0].finalScore, null);

  const detail = resOf();
  await env.controller.getEvaluation(env.adminReq({ params: { id: compositeId } }), detail, nextFail);
  assert.equal(detail.statusCode, 200, JSON.stringify(detail.body));
  assert.equal(detail.body.data.evaluationId, compositeId);
  assert.equal(detail.body.data.judgingStatus, "not_started");
  assert.ok(Array.isArray(detail.body.data.groups) && detail.body.data.groups.length > 0);

  const saved = resOf();
  await env.controller.updateEvaluation(
    env.adminReq({
      params: { id: compositeId },
      body: { evaluation: { scipScore: { hindexScore: 12 } } },
    }),
    saved,
    nextFail,
  );
  assert.equal(saved.statusCode, 200, JSON.stringify(saved.body));
  assert.equal(env.models.Evaluation._store.length, 1, "first save creates the evaluation document");
  assert.equal(env.models.Evaluation._store[0].evaluation.scipScore.hindexScore, 12);
  assert.notEqual(String(saved.body.data.evaluationId), compositeId, "response uses the real document id");

  const relisted = resOf();
  await env.controller.listEvaluations(env.adminReq({ query: {} }), relisted, nextFail);
  assert.equal(relisted.body.total, 1);
  assert.equal(String(relisted.body.data[0].evaluationId), String(env.models.Evaluation._store[0]._id));
});

// ── تعيين بلا مستند (لم يبدأ التحكيم): البدء من القائمة/التفاصيل والسجل والملاحظة بلا أخطاء ──
test("exceptions: starting a not-started assignment (composite id) creates the doc, audits it, and stays out of the average", async () => {
  const env = buildEnv();
  env.models.Evaluation._store.length = 0;
  env.models.Application._store[0].judgeProgress[0].status = "not_started";
  const compositeId = `${env.ids.applicationId}__${env.ids.judgeId}`;
  const supervisorReq = (overrides = {}) =>
    reqOf({ user: { _id: env.ids.supervisorId, role: "supervisor" }, ...overrides });

  // فتح السجل لتعيين لم يبدأ بعد: فارغ صالح بدل خطأ
  const history = resOf();
  await env.controller.getHistory(
    supervisorReq({ params: { entityType: "evaluation", entityId: compositeId } }),
    history,
    nextFail,
  );
  assert.equal(history.statusCode, 200, JSON.stringify(history.body));
  assert.equal(history.body.data.length, 0);

  // بدء التحكيم فقط (بلا درجات): ينتقل للبدء، يُنشأ المستند، ويُكتب السجل بمعرّفه الحقيقي
  const started = resOf();
  await env.controller.updateEvaluation(
    supervisorReq({
      params: { id: compositeId },
      body: { evaluation: {}, judgingStatus: "started", reason: "بدء من قائمة التحكيمات" },
    }),
    started,
    nextFail,
  );
  assert.equal(started.statusCode, 200, JSON.stringify(started.body));
  assert.equal(started.body.data.judgingStatus, "started");
  assert.equal(env.models.Application._store[0].judgeProgress[0].status, "started");
  assert.equal(env.models.Evaluation._store.length, 1, "first start creates the evaluation document");
  const createdId = String(env.models.Evaluation._store[0]._id);
  assert.equal(String(started.body.data.evaluationId), createdId);
  assert.ok(
    env.models.AuditLog._store.some(
      (row) =>
        String(row.entityId) === createdId &&
        row.field === "judgingStatus" &&
        row.before === "not_started" &&
        row.after === "started",
    ),
    "audit written against the real document id",
  );
  // المستند الفارغ لا يدخل في متوسط الطلب
  assert.equal(env.models.Application._store[0].finalAvgScore, null);
  assert.deepEqual(env.models.Application._store[0].judgmentsBy, []);

  // ملاحظة على تحكيم بلا مستند (معرّف مركّب جديد بعد مسح المستندات): تُنشئه وتُخزَّن بمعرّفه
  env.models.Evaluation._store.length = 0;
  env.models.Application._store[0].judgeProgress[0].status = "not_started";
  const noteRes = resOf();
  await env.controller.createNote(
    env.adminReq({
      body: { targetType: "evaluation", targetId: compositeId, body: "ملاحظة على تعيين لم يبدأ", visibility: "judge" },
    }),
    noteRes,
    nextFail,
  );
  assert.equal(noteRes.statusCode, 201, JSON.stringify(noteRes.body));
  assert.equal(env.models.Evaluation._store.length, 1, "note creates the evaluation document");
  assert.equal(
    String(env.models.ApplicationNote._store[0].targetId),
    String(env.models.Evaluation._store[0]._id),
    "note stored against the real evaluation id",
  );

  // إنهاء مباشر من «لم يبدأ» على تعيين بلا مستند: يُنشأ المستند مقفولًا وتُكتب حالة التحكيم في السجل
  env.models.Evaluation._store.length = 0;
  env.models.Application._store[0].judgeProgress[0].status = "not_started";
  const finished = resOf();
  await env.controller.updateEvaluation(
    supervisorReq({
      params: { id: compositeId },
      body: {
        evaluation: { scipScore: { hindexScore: 5 } },
        judgingStatus: "finished",
        verdict: "مقبول",
        reason: "إنهاء مباشر من التفاصيل",
      },
    }),
    finished,
    nextFail,
  );
  assert.equal(finished.statusCode, 200, JSON.stringify(finished.body));
  assert.equal(finished.body.data.judgingStatus, "finished");
  assert.equal(env.models.Evaluation._store.length, 1, "finish creates the evaluation document");
  assert.ok(env.models.Evaluation._store[0].lockedByJudgeAt, "created document is locked at finish");
  assert.ok(
    env.models.AuditLog._store.some(
      (row) =>
        String(row.entityId) === String(env.models.Evaluation._store[0]._id) &&
        row.field === "judgingStatus" &&
        row.before === "not_started" &&
        row.after === "finished",
    ),
    "finish transition audited",
  );

  // فتح التفاصيل نفسها بالمعرّف المركّب (قبل أي حفظ) لا يرمي CastError
  env.models.Evaluation._store.length = 0;
  env.models.Application._store[0].judgeProgress[0].status = "not_started";
  const detail = resOf();
  await env.controller.getEvaluation(supervisorReq({ params: { id: compositeId } }), detail, nextFail);
  assert.equal(detail.statusCode, 200, JSON.stringify(detail.body));
  assert.equal(detail.body.data.judgingStatus, "not_started");
});

// ── getCounts: notes.judge + edited (عدد الكيانات عليها تعديل فعلي) ──
test("exceptions: getCounts returns notes.judge and distinct edited evaluation/application counts", async () => {
  const env = buildEnv();
  await env.controller.createNote(
    env.adminReq({
      body: { targetType: "judge", targetId: env.ids.judgeId, body: "للمحكم", visibility: "judge" },
    }),
    resOf(),
    nextFail,
  );
  await env.controller.createNote(
    env.adminReq({
      body: { targetType: "application", targetId: env.ids.applicationId, body: "للمتقدم", visibility: "applicant" },
    }),
    resOf(),
    nextFail,
  );
  await env.controller.createNote(
    env.adminReq({
      body: { targetType: "judge", targetId: env.ids.judgeId, body: "داخلي", visibility: "internal" },
    }),
    resOf(),
    nextFail,
  );
  // صفوف سجل مزروعة لتجربة التمييز: تحكيمان متميزان (أحدهما مكرر) وطلب واحد.
  const otherEvaluationId = oid();
  for (const [entityType, entityId] of [
    ["evaluation", env.ids.evaluationId],
    ["evaluation", env.ids.evaluationId],
    ["evaluation", otherEvaluationId],
    ["application", env.ids.applicationId],
  ]) {
    await env.models.AuditLog.create({
      entityType,
      entityId,
      field: "status",
      before: "a",
      after: "b",
      actor: env.ids.adminId,
      actorRole: "admin",
      at: new Date(),
    });
  }

  const counts = resOf();
  await env.controller.getCounts(env.adminReq({ query: {} }), counts, nextFail);
  assert.equal(counts.statusCode, 200, JSON.stringify(counts.body));
  assert.equal(counts.body.data.byState.notes.judge, 1);
  assert.equal(counts.body.data.byState.notes.total, 3);
  assert.equal(counts.body.data.evaluationsEdited, 2);
  assert.equal(counts.body.data.applicationsEdited, 1);
  assert.equal(counts.body.data.byState.evaluations.edited, 2);
  assert.equal(counts.body.data.byState.applications.edited, 1);
});

// ── ملاحظات الاستمارة evaluation.notes: حفظ/عرض/سجل/استرجاع دون مساس بالإجمالي ──
test("exceptions: evaluation.notes round-trips through groups, audits, and restores without changing finalScore", async () => {
  const env = buildEnv();
  const finalBefore = env.models.Evaluation._store[0].evaluation.finalScore;
  const put = resOf();
  await env.controller.updateEvaluation(
    env.adminReq({
      params: { id: env.ids.evaluationId },
      body: {
        reason: "ملاحظات استثنائية",
        evaluation: {
          notes: {
            "scipScore.hindexScore": "  ملاحظة معيار  ",
            scipScore: "ملاحظة قسم",
            "unknown.key": "تُتجاهل",
            "scipScore.citationsScore": "   ",
          },
        },
      },
    }),
    put,
    nextFail,
  );
  assert.equal(put.statusCode, 200, JSON.stringify(put.body));
  const storedNotes = env.models.Evaluation._store[0].evaluation.notes;
  assert.deepEqual(storedNotes, {
    "scipScore.hindexScore": "ملاحظة معيار",
    scipScore: "ملاحظة قسم",
  });
  assert.equal(env.models.Evaluation._store[0].evaluation.finalScore, finalBefore, "notes never affect totals");

  const noteAudits = env.models.AuditLog._store.filter((a) =>
    String(a.field).startsWith("evaluation.notes."),
  );
  assert.deepEqual(
    noteAudits.map((a) => a.field).sort(),
    ["evaluation.notes.scipScore", "evaluation.notes.scipScore.hindexScore"],
  );

  const detail = resOf();
  await env.controller.getEvaluation(
    env.adminReq({ params: { id: env.ids.evaluationId } }),
    detail,
    nextFail,
  );
  assert.equal(detail.statusCode, 200, JSON.stringify(detail.body));
  for (const group of detail.body.data.groups) {
    assert.equal(typeof group.notes, "object", `group ${group.key} carries a notes object`);
    assert.notEqual(group.notes, null);
  }
  const scipGroup = detail.body.data.groups.find((g) => g.key === "scipScore");
  assert.equal(scipGroup.notes["scipScore.hindexScore"], "ملاحظة معيار");
  assert.equal(scipGroup.notes.scipScore, "ملاحظة قسم");

  // مسح ملاحظة المعيار يزيلها من الخريطة.
  const clear = resOf();
  await env.controller.updateEvaluation(
    env.adminReq({
      params: { id: env.ids.evaluationId },
      body: { reason: "مسح ملاحظة", evaluation: { notes: { "scipScore.hindexScore": "" } } },
    }),
    clear,
    nextFail,
  );
  assert.equal(clear.statusCode, 200, JSON.stringify(clear.body));
  assert.equal(env.models.Evaluation._store[0].evaluation.notes["scipScore.hindexScore"], undefined);
  assert.equal(env.models.Evaluation._store[0].evaluation.finalScore, finalBefore);

  // استرجاع تغيير ملاحظة من السجل يعيد القيمة السابقة (null = مسح).
  const restoreRes = resOf();
  await env.controller.restoreHistory(
    env.adminReq({ params: { id: String(noteAudits.find((a) => a.field === "evaluation.notes.scipScore.hindexScore")._id) }, body: {} }),
    restoreRes,
    nextFail,
  );
  assert.equal(restoreRes.statusCode, 200, JSON.stringify(restoreRes.body));
  assert.equal(env.models.Evaluation._store[0].evaluation.notes["scipScore.hindexScore"], undefined);
  assert.equal(env.models.Evaluation._store[0].evaluation.notes.scipScore, "ملاحظة قسم");
});

// ── derivedFrom: القيم المفردة المشتقة من صفوف الأبحاث دون كشف أسماء المسارات للواجهة ──
test("exceptions: buildGroups exposes derivedFrom for research-derived scalar groups", async () => {
  const { buildGroups } = require("../services/exceptionEvaluationService");
  const researchId = oid();
  const superiorityHumanEntry = {
    Evaluation: require("../models/superiority/human/evaluation"),
    scoring: require("../utils/superiority/human/scoring"),
  };
  const groups = buildGroups(
    {
      councilApprovedResearchScore: 5,
      internationalResearchScore: 7,
      researchScores: [{ researchId, researchScore: 2, researcherRoleScore: 1, note: "صف أول" }],
      councilApproved: [{ researchId: oid(), researchScore: 3, note: "" }],
      notes: { internationalResearchScore: "ملاحظة نشر دولي", scipScore: "x" },
    },
    superiorityHumanEntry,
  );
  const council = groups.find((g) => g.key === "councilApprovedResearchScore");
  const international = groups.find((g) => g.key === "internationalResearchScore");
  assert.equal(council.derivedFrom, "councilApproved");
  assert.equal(international.derivedFrom, "researchScores");
  assert.equal(international.notes.internationalResearchScore, "ملاحظة نشر دولي");
  const researchRows = groups.find((g) => g.key === "researchScores");
  assert.equal(researchRows.rows[0].note, "صف أول");
  assert.equal(researchRows.rows[0].rowTotal, 3);

  const appreciationHumanEntry = {
    Evaluation: require("../models/appreciation/human/evaluation"),
    scoring: require("../utils/appreciation/human/scoring"),
  };
  const humanGroups = buildGroups(
    {
      councilApprovedResearchScore: 9,
      researchScores: [{ researchId, researchScore: 4, researcherRoleScore: 0, note: "" }],
      councilApproved: [{ researchId: oid(), researchScore: 1, note: "" }],
      notes: {},
    },
    appreciationHumanEntry,
  );
  const humanCouncil = humanGroups.find((g) => g.key === "councilApprovedResearchScore");
  assert.equal(humanCouncil.derivedFrom, "councilApproved+researchScores");
});

// ── صفوف المجلس: درجة دور الباحث بحد أقصى 2 في كل تركيبات القطاع الإنساني ──
test("exceptions: councilApproved rows carry researcherRoleScore max in human entries", async () => {
  const { buildGroups, validateAndRecompute } = require("../services/exceptionEvaluationService");
  const entries = [
    ["appreciation-human", require("../models/appreciation/human/evaluation"), require("../utils/appreciation/human/scoring")],
    ["encouraging-human", require("../models/encouraging/human/evaluation"), require("../utils/encouraging/human/scoring")],
    ["superiority-human", require("../models/superiority/human/evaluation"), require("../utils/superiority/human/scoring")],
  ];
  for (const [key, Evaluation, scoring] of entries) {
    const researchId = oid();
    const entry = { key, Evaluation, scoring };
    const groups = buildGroups(
      { councilApproved: [{ researchId, researchScore: 5, researcherRoleScore: 2, note: "" }] },
      entry,
    );
    const councilRows = groups.find((g) => g.key === "councilApproved");
    assert.equal(councilRows.rowMaxes.researcherRoleScore, 2, key);
    assert.equal(councilRows.rows[0].researcherRoleScore, 2, key);
    assert.throws(
      () =>
        validateAndRecompute(
          { councilApproved: [{ researchId, researchScore: 5, researcherRoleScore: 2 }] },
          { councilApproved: [{ researchId, researchScore: 5, researcherRoleScore: 3 }] },
          entry,
        ),
      (err) => err.status === 400 && String(err.field).endsWith(".researcherRoleScore"),
      key,
    );
  }
});

// ── القطاع العام (تفوق): صفوف أبحاث من الطلب تُغذّي بندَي القسم المجمّع ──
test("exceptions: general superiority synthesizes research rows and maps sums to section leaves", async () => {
  const { buildGroups, validateAndRecompute } = require("../services/exceptionEvaluationService");
  const entry = {
    key: "superiority-general",
    Evaluation: require("../models/superiority/general/evaluation"),
    scoring: require("../utils/superiority/general/scoring"),
  };
  const r1 = oid();
  const r2 = oid();
  const stored = {
    scipScore: { total: 20, hindexScore: 12, citationsScore: 8 },
    internationalResearchEvaluationScore: { total: 10, quartileScore: 9, researchRoleScore: 1 },
    scientificActivity: {
      total: 10, awardsGrantsPatents: 1, scientificBodyMembership: 1, conferenceParticipation: 1,
      thesisSupervision: 1, publishedWorks: 1, reviewActivities: 1, fundedResearch: 2, communityActivities: 2,
    },
    finalScore: 40,
  };
  const groups = buildGroups(stored, entry, { internationalResearchEvaluation: [{ _id: r1 }, { _id: r2 }] });
  const rowsGroup = groups.find((g) => g.key === "researchScores");
  assert.ok(rowsGroup, "researchScores group synthesized");
  assert.deepEqual(rowsGroup.mapsTo, {
    researchScore: "internationalResearchEvaluationScore.quartileScore",
    researcherRoleScore: "internationalResearchEvaluationScore.researchRoleScore",
  });
  assert.deepEqual(rowsGroup.rows.map((r) => r.researchId), [r1, r2]);
  assert.deepEqual(rowsGroup.rows.map((r) => r.researchScore), [null, null]);

  const payload = JSON.parse(JSON.stringify(stored));
  // سقف درجة البحث الواحد في الاستمارة: Q1=4 كحد أقصى لدرجة الربع، و2 للدور.
  payload.researchScores = [
    { researchId: r1, researchScore: 4, researcherRoleScore: 1, note: "" },
    { researchId: r2, researchScore: 3, researcherRoleScore: 0.5, note: "ملاحظة" },
  ];
  const { next } = validateAndRecompute(stored, payload, entry);
  assert.equal(next.internationalResearchEvaluationScore.quartileScore, 7);
  assert.equal(next.internationalResearchEvaluationScore.researchRoleScore, 1.5);
  assert.equal(next.internationalResearchEvaluationScore.total, 8.5);
  assert.equal(next.finalScore, 38.5);
  assert.equal(next.researchScores.length, 2);

  // إرسال الصفوف بلا أي درجة متغيّرة (ملاحظة فقط) لا يمسّ البنود المجمّعة المخزّنة.
  const noteOnlyPayload = JSON.parse(JSON.stringify(stored));
  noteOnlyPayload.researchScores = [
    { researchId: r1, researchScore: null, researcherRoleScore: null, note: "ملاحظة فقط" },
    { researchId: r2, researchScore: null, researcherRoleScore: null, note: "" },
  ];
  const noteOnly = validateAndRecompute(stored, noteOnlyPayload, entry);
  assert.equal(noteOnly.next.internationalResearchEvaluationScore.quartileScore, 9);
  assert.equal(noteOnly.next.internationalResearchEvaluationScore.researchRoleScore, 1);
});

// ── مجاميع القائمة: من الصفوف إن وُجدت وإلا من بندَي القسم المجمّع ──
test("exceptions: researchSubtotals sums rows or falls back to aggregate leaves", async () => {
  const { researchSubtotals } = require("../services/exceptionEvaluationService");
  assert.deepEqual(
    researchSubtotals({
      researchScores: [{ researchScore: 4, researcherRoleScore: 2 }],
      councilApproved: [{ researchScore: 5, researcherRoleScore: 1 }],
    }),
    { researchScoreTotal: 9, researcherRoleScoreTotal: 3 },
  );
  assert.deepEqual(
    researchSubtotals({
      internationalResearchEvaluationScore: { quartileScore: 9, researcherRoleScore: 1 },
    }),
    { researchScoreTotal: 9, researcherRoleScoreTotal: 1 },
  );
  assert.deepEqual(researchSubtotals({}), { researchScoreTotal: null, researcherRoleScoreTotal: null });
});
