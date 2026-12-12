process.env.JWT_SECRET ||= "test-secret";
process.env.PDF_PREWARM = "0";

// تخزين الدرجات في الـevaluations — جائزة التقديرية (العلوم الإنسانية):
// درجة كل محكّم لكل بند + المتوسط النهائي مخزَّنان في مستندات الـevaluations نفسها،
// والمتوسط يتحدّث لما أي محكّم يحفظ أو يعدّل، والسقوف (بند/قسم/إجمالي 100) مطبَّقة.
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const { test } = require("node:test");

const { createEvaluationController } = require("../../controller/encouraging/human/evaluationFactory");
const { createApplicationController } = require("../../controller/encouraging/human/applicationFactory");
const config = require("../../utils/encouraging/human/scoring");
const { normalizeEvaluation } = require("../../utils/encouraging/human/scoring");

const JUDGMENT_PENDING_STATUS = "قيد المراجعة";
const appRef = "507f1f77bcf86cd799439011";

// ── 1) السقوف: بند / قسم / إجمالي 100 ──
test("encouraging-human caps: item cap, section cap, total capped at 100", () => {
  const input = {
    councilApprovedResearchScore: 999,
    scientificActivity: Object.fromEntries(
      config.activityItems.map((item) => [item.key, item.max + 50]),
    ),
    ...(config.limits.researchEvaluation
      ? {
          internationalResearchEvaluationScore: {
            researchTypeScore: 999,
            researchRoleScore: 999,
          },
        }
      : {}),
    ...(config.limits.community
      ? { communityActivities: { communityActivitiesSub: 999, administrativePositions: 999 } }
      : {}),
  };
  const ev = normalizeEvaluation(input, {}, config);
  for (const item of config.activityItems) {
    assert.equal(ev.scientificActivity[item.key], item.max, `item cap ${item.key}`);
  }
  assert.equal(ev.scientificActivity.total, config.limits.activity.total, "section cap");
  if (config.limits.community) {
    assert.equal(ev.communityActivities.communityActivitiesSub, config.limits.community.communityActivitiesSub);
    assert.equal(ev.communityActivities.administrativePositions, config.limits.community.administrativePositions);
    assert.equal(ev.communityActivities.total, config.limits.community.total, "section cap");
  }
  if (config.limits.researchEvaluation) {
    assert.equal(
      ev.internationalResearchEvaluationScore.researchTypeScore,
      config.limits.researchEvaluation.researchTypeScore,
      "item cap",
    );
    assert.equal(
      ev.internationalResearchEvaluationScore.researchRoleScore,
      config.limits.researchEvaluation.researchRoleScore,
      "item cap",
    );
    assert.equal(
      ev.internationalResearchEvaluationScore.total,
      config.limits.researchEvaluation.total,
      "section cap",
    );
  }
  assert.equal(ev.councilApprovedResearchScore, config.limits.publishing, "section cap");
  assert.equal(ev.finalScore, 100, "total capped at 100");
});

// ── 2) الـstubs: موديلات في الذاكرة ──
let idSeq = 0;
const nextId = () => new mongoose.Types.ObjectId().toString();

const makeEvaluationStub = () => {
  const store = [];
  const calls = { updateMany: [] };
  class Evaluation {
    constructor(data) {
      Object.assign(this, data);
      if (!this._id) this._id = nextId();
    }
    async save() {
      if (!store.includes(this)) store.push(this);
      return this;
    }
    static find({ application }) {
      const rows = store.filter((e) => String(e.application) === String(application));
      return { select: () => ({ lean: async () => rows }) };
    }
    static async findOne(criteria) {
      return (
        store.find(
          (e) =>
            String(e.application) === String(criteria.application) &&
            (criteria.judgeId !== undefined
              ? String(e.judgeId) === String(criteria.judgeId)
              : criteria._id !== undefined
                ? String(e._id) === String(criteria._id)
                : true),
        ) || null
      );
    }
    static async updateMany(filter, update) {
      calls.updateMany.push({ filter, update });
      for (const e of store) {
        if (String(e.application) !== String(filter.application)) continue;
        if (Array.isArray(update)) {
          // تحديث بـpipeline: درجة المحكّم نفسها تُنسخ إلى myFinalScore
          if (update.some((stage) => stage.$set?.myFinalScore)) {
            e.myFinalScore = e.evaluation?.finalScore ?? null;
          }
        } else if (update?.$set) {
          Object.assign(e, update.$set);
        }
      }
      return { modifiedCount: store.length };
    }
    static async deleteMany(filter) {
      calls.deleteMany = filter;
      for (const e of [...store]) {
        if (String(e.application) === String(filter.application)) store.splice(store.indexOf(e), 1);
      }
      return { deletedCount: 1 };
    }
  }
  Evaluation.store = store;
  Evaluation.calls = calls;
  return Evaluation;
};

const makeApplicationStub = (application) => {
  application.updates = [];
  return {
    // يدعم الاستدعاءين: await findById(id) و findById(id).lean()
    // استدعاء متزامن يرجّع query-like: يدعم await findById(id) و findById(id).lean()
    findById: (id) => {
      const doc = String(application._id) === String(id) ? application : null;
      if (!doc) return null;
      return { lean: async () => doc, then: (resolve) => Promise.resolve(doc).then(resolve) };
    },
    updateOne: async (filter, update) => {
      application.updates.push({ filter, update });
      return { ok: 1 };
    },
  };
};

const makeReqRes = (user, params, body) => {
  let response = null;
  const res = {
    statusCode: null,
    status(code) { this.statusCode = code; return this; },
    json(payload) { response = payload; return payload; },
  };
  return { req: { user, params, body }, res, response: () => response };
};

const judge = (id) => ({ _id: id, role: "judge" });

// ── 3) المتوسط بين محكّمين يتخزن في مستندات الـevaluations ويتحدّث ──
test("encouraging-human: final average lives on the application only while each judge's score stays on the evaluation", async () => {
  const application = {
    _id: appRef,
    status: "pending",
    judgmentIds: ["judge-a", "judge-b", "judge-c"],
    judgeProgress: [],
  };
  const Evaluation = makeEvaluationStub();
  const ctrl = createEvaluationController({
    Application: makeApplicationStub(application),
    Evaluation,
    normalizeEvaluation: (payload) => normalizeEvaluation(payload, application, config),
    limits: config.limits,
    judgmentPendingStatus: JUDGMENT_PENDING_STATUS,
    loggerModule: "test",
  });

  // محكّم أول
  let { req, res, response } = makeReqRes(judge("judge-a"), { id: appRef }, {
    evaluation: { councilApprovedResearchScore: 10 },
  });
  await ctrl.createEvaluation(req, res);
  assert.equal(res.statusCode, 201, "first judge saved");
  assert.equal(response().data.summary.finalAvgScore, 10, "single judge average");

  // محكّم ثانٍ → المتوسط يتحدّث في مستندات الـevaluations نفسها
  ({ req, res, response } = makeReqRes(judge("judge-b"), { id: appRef }, {
    evaluation: { councilApprovedResearchScore: 30 },
  }));
  await ctrl.createEvaluation(req, res);
  assert.equal(res.statusCode, 201, "second judge saved");
  assert.equal(response().data.summary.finalAvgScore, 20, "average of two judges");
  const stored = response().data.summary.finalAvgScore;
  assert.equal(
    application.updates.at(-1).update.$set.finalAvgScore,
    stored,
    "average stored on the application",
  );
  assert.equal(
    Evaluation.store.every((e) => e.myFinalScore === e.evaluation.finalScore),
    true,
    "each judge's own score is stored on their evaluation",
  );

  // تعديل درجة محكّم بعد الحفظ → المتوسط يتحدّث
  const mine = Evaluation.store.find((e) => e.judgeId === "judge-b");
  ({ req, res, response } = makeReqRes(judge("judge-b"), { id: appRef, evaluationId: String(mine._id) }, {
    evaluation: { councilApprovedResearchScore: 25 },
  }));
  await ctrl.updateEvaluation(req, res);
  assert.equal(res.statusCode, 200, "edit saved");
  assert.equal(response().data.summary.finalAvgScore, 17.5, "average updated after edit");
  assert.equal(
    application.updates.at(-1).update.$set.finalAvgScore,
    17.5,
    "average re-synced on the application",
  );

  // محكّم ثالث → متوسط تلاتة
  ({ req, res, response } = makeReqRes(judge("judge-c"), { id: appRef }, {
    evaluation: { councilApprovedResearchScore: 30 },
  }));
  await ctrl.createEvaluation(req, res);
  assert.equal(response().data.summary.finalAvgScore, 21.67, "average of three judges");
  assert.equal(application.updates.at(-1).update.$set.finalAvgScore, 21.67);
});

// ── 4) المسودة ممنوع يقيّمها المحكّم ──
test("encouraging-human: judges cannot evaluate a draft", async () => {
  const application = { _id: appRef, status: "draft", judgmentIds: ["judge-a"] };
  const Evaluation = makeEvaluationStub();
  const ctrl = createEvaluationController({
    Application: makeApplicationStub(application),
    Evaluation,
    normalizeEvaluation: (payload) => normalizeEvaluation(payload, application, config),
    limits: config.limits,
    judgmentPendingStatus: JUDGMENT_PENDING_STATUS,
    loggerModule: "test",
  });
  const { req, res, response } = makeReqRes(judge("judge-a"), { id: appRef }, {
    evaluation: { councilApprovedResearchScore: 10 },
  });
  await ctrl.createEvaluation(req, res);
  assert.equal(res.statusCode, 400);
  assert.equal(response().code, "CANNOT_EVALUATE_DRAFT");
  assert.equal(Evaluation.store.length, 0);
});

// ── 5) cascade delete يمسح الـevaluation (والـgrades مش موجودة أصلًا) ──
test("encouraging-human: cascade delete removes the evaluation, no grades collection is touched", async () => {
  const owner = "507f191e810c19729de860ea";
  const application = {
    _id: appRef,
    applicantId: owner,
    status: "draft",
    judgmentIds: [],
    internationalResearchEvaluation: [],
    councilApprovedResearch: [],
    toObject: () => ({ ...application, _id: appRef }),
    deleteOne: async () => { application.deleted = true; return { ok: 1 }; },
  };
  // الـfactory بستخدم موديل Attachment الحقيقي — نعطّله في الذاكرة للتيست
  const Attachment = require("../../models/global/Attachment");
  const realFind = Attachment.find;
  const realDeleteMany = Attachment.deleteMany;
  Attachment.find = () => ({ lean: async () => [] });
  Attachment.deleteMany = async (filter) => {
    Attachment.deletedMany = filter;
    return {};
  };
  try {
    const Evaluation = makeEvaluationStub();
    const ctrl = createApplicationController({
      Application: makeApplicationStub(application),
      Evaluation,
      statusValues: ["draft", "pending"],
      requiredItemFiles: [],
      loggerModule: "test",
    });

    const { req, res, response } = makeReqRes({ _id: owner, role: "applicant" }, { id: appRef }, {});
    await ctrl.deleteApplication(req, res);
    assert.equal(res.statusCode, 200, "delete succeeded");
    assert.equal(application.deleted, true, "application deleted");
    assert.deepEqual(Evaluation.calls.deleteMany, { application: appRef }, "evaluation cascade-deleted");
    assert.deepEqual(Attachment.deletedMany, { applicationId: appRef }, "attachments cascade-deleted");
    assert.ok(response().data === undefined || response().data.message, "message returned");
  } finally {
    Attachment.find = realFind;
    Attachment.deleteMany = realDeleteMany;
  }
});


// ── 6) المتوسط يُقرأ من الـevaluations في تفاصيل الطلب (وليس من حقل قديم على الطلب) ──
test('encouraging-human: getApplication reads the final average from the evaluations', async () => {
  const application = {
    _id: appRef,
    applicantId: '507f191e810c19729de860ea',
    status: 'pending',
    judgmentIds: ['judge-a'],
    judgeProgress: [],
    finalAvgScore: 999, // قيمة قديمة متخزنة على الطلب يجب ألا تُقرأ
  };
  const Evaluation = makeEvaluationStub();
  const store = Evaluation.store;
  store.push(
    new Evaluation({ application: appRef, judgeId: 'judge-a', statusOfJudgment: JUDGMENT_PENDING_STATUS, evaluation: { councilApprovedResearchScore: 10, finalScore: 10 } }),
    new Evaluation({ application: appRef, judgeId: 'judge-b', statusOfJudgment: JUDGMENT_PENDING_STATUS, evaluation: { councilApprovedResearchScore: 18, finalScore: 18 } }),
  );
  Evaluation.calls.updateMany.push({ update: { $set: { finalAvgScore: 14 } } });
  for (const e of store) e.finalAvgScore = 14;

  const chain = { populate: () => chain, lean: async () => application };
  const Application = {
    findById: (id) => (String(application._id) === String(id) ? chain : null),
    updateOne: async () => ({ ok: 1 }),
  };
  // find بواجهة query كاملة (select/populate/sort/lean) لمسار الـsummary
  const realFind = Evaluation.find;
  Evaluation.find = (criteria) => {
    const rows = store.filter((e) => String(e.application) === String(criteria.application));
    const q = {
      select: () => q,
      populate: () => q,
      sort: () => q,
      lean: async () => rows,
    };
    return q;
  };
  const ctrl = createEvaluationController({
    Application,
    Evaluation,
    normalizeEvaluation: (payload) => normalizeEvaluation(payload, application, config),
    limits: config.limits,
    judgmentPendingStatus: JUDGMENT_PENDING_STATUS,
    loggerModule: 'test',
  });

  const { req, res, response } = makeReqRes({ _id: 'sup-1', role: 'supervisor' }, { id: appRef }, {});
  await ctrl.getEvaluationSummary(req, res);
  assert.equal(res.statusCode, 200, 'summary loaded');
  assert.equal(response().data.finalAvgScore, 14, 'average computed from stored evaluations');
  assert.equal(response().data.evaluationsCount, 2);
});

// ── 7) حفظ متزامن لمحكّمين: الاستعلام الحديث بعد كل كتابة يضبط المتوسط ──
test('encouraging-human: concurrent saves still store the correct average on the application', async () => {
  const application = {
    _id: appRef,
    status: 'pending',
    judgmentIds: ['judge-a', 'judge-b', 'judge-c'],
    judgeProgress: [],
  };
  const Evaluation = makeEvaluationStub();
  const ctrl = createEvaluationController({
    Application: makeApplicationStub(application),
    Evaluation,
    normalizeEvaluation: (payload) => normalizeEvaluation(payload, application, config),
    limits: config.limits,
    judgmentPendingStatus: JUDGMENT_PENDING_STATUS,
    loggerModule: 'test',
  });

  const mk = (id, score) => makeReqRes(judge(id), { id: appRef }, { evaluation: { councilApprovedResearchScore: score } });
  await ctrl.createEvaluation(...Object.values(mk('judge-a', 10)));
  await Promise.all([
    ctrl.createEvaluation(...Object.values(mk('judge-b', 18))),
    ctrl.createEvaluation(...Object.values(mk('judge-c', 18))),
  ]);
  const expected = Math.round(((10 + 18 + 18) / 3) * 100) / 100;
  assert.equal(Evaluation.store.length, 3, 'three evaluations saved');
  assert.equal(
    application.updates.at(-1).update.$set.finalAvgScore,
    expected,
    'avg synced on the application after concurrent saves',
  );
});

// ── 8) صف بحث بملاحظة فقط (من غير درجة) يُحفظ — الفرونت بيبعته والباك ما يمسحهوش ──
test("encouraging-human: note-only research rows survive normalizeEvaluation", () => {
  const councilId = "507f1f77bcf86cd799439021";
  const intlId = "507f1f77bcf86cd799439022";
  const application = {
    councilApprovedResearch: [{ _id: councilId }],
    internationalResearchEvaluation: [{ _id: intlId }],
  };
  const ev = normalizeEvaluation(
    {
      councilApproved: [{ researchId: councilId, note: "ملاحظة مجلس" }],
      researchScores: [{ researchId: intlId, note: "ملاحظة دولي" }],
    },
    application,
    config,
  );
  assert.equal(ev.councilApproved.length, 1, "council note-only row kept in councilApproved");
  assert.equal(ev.councilApproved[0].note, "ملاحظة مجلس");
  assert.equal(ev.councilApproved[0].researchScore, undefined);
  assert.equal(ev.researchScores.length, 1, "international note-only row kept in researchScores");
  assert.equal(ev.researchScores[0].note, "ملاحظة دولي");
});

// ── 9) مفاتيح notes الغلط تُصفّى في normalize (ما تتخزنش وتظهر «—» في PDF) ──
test("encouraging-human: normalizeEvaluation drops unknown notes keys, keeps valid ones", () => {
  const ev = normalizeEvaluation(
    {
      councilApprovedResearchScore: 5,
      notes: {
        "scientificActivity.publishedWorks": "مفتاح غلط",
        "scientificActivity.fundedResearch": "مفتاح صح",
        "internationalResearchEvaluationScore.researchTypeScore": "صح تاني",
        leafOnlyKey: "ورقة بس",
      },
    },
    {},
    config,
  );
  assert.deepEqual(Object.keys(ev.notes).sort(), [
    "internationalResearchEvaluationScore.researchTypeScore",
    "scientificActivity.fundedResearch",
  ]);
});

// ── 10) zod: مفتاح notes غلط يُرفض، وصفوف note-only لوحدها ما تكفيش للـrefine ──
test("encouraging-human: evaluation schema whitelists notes keys and requires a real score", () => {
  const { createEvaluationSchema } = require("../../validators/encouraging/humanEvaluationValidators");
  const badKey = createEvaluationSchema.safeParse({
    evaluation: {
      councilApprovedResearchScore: 5,
      notes: { "scientificActivity.publishedWorks": "x" },
    },
  });
  assert.equal(badKey.success, false, "unknown notes key rejected");

  const noteOnly = createEvaluationSchema.safeParse({
    evaluation: {
      researchScores: [
        { researchId: "507f1f77bcf86cd799439022", note: "ملاحظة بس" },
      ],
    },
  });
  assert.equal(noteOnly.success, false, "note-only rows alone do not satisfy at-least-one-score refine");

  const ok = createEvaluationSchema.safeParse({
    evaluation: {
      councilApprovedResearchScore: 5,
      notes: { "scientificActivity.fundedResearch": "تمام" },
      researchScores: [
        { researchId: "507f1f77bcf86cd799439022", note: "ملاحظة" },
      ],
    },
  });
  assert.equal(ok.success, true, "valid key + real score + note-only row accepted");
});

// ── 11) researchId غريب على الطلب يُرفض 400 في الإنشاء والتعديل من غير تخزين ──
test("encouraging-human: foreign researchId rejected on create and update", async () => {
  const ownedId = "507f1f77bcf86cd799439021";
  const foreignId = "507f1f77bcf86cd799439099";
  const application = {
    _id: appRef,
    status: "pending",
    judgmentIds: ["judge-a"],
    judgeProgress: [],
    councilApprovedResearch: [{ _id: ownedId }],
    internationalResearchEvaluation: [],
  };
  const Evaluation = makeEvaluationStub();
  const ctrl = createEvaluationController({
    Application: makeApplicationStub(application),
    Evaluation,
    normalizeEvaluation: (payload) => normalizeEvaluation(payload, application, config),
    limits: config.limits,
    judgmentPendingStatus: JUDGMENT_PENDING_STATUS,
    loggerModule: "test",
  });

  let { req, res, response } = makeReqRes(judge("judge-a"), { id: appRef }, {
    evaluation: {
      researchScores: [{ researchId: foreignId, researchScore: 3 }],
    },
  });
  await ctrl.createEvaluation(req, res);
  assert.equal(res.statusCode, 400, "foreign researchId rejected on create");
  assert.equal(response().code, "EVALUATION_RESEARCH_NOT_FOUND");
  assert.equal(Evaluation.store.length, 0, "nothing stored on rejected create");

  // إنشاء سليم ببحث مملوك، ثم تعديل ببحث غريب
  ({ req, res, response } = makeReqRes(judge("judge-a"), { id: appRef }, {
    evaluation: {
      councilApproved: [{ researchId: ownedId, researchScore: 4 }],
    },
  }));
  await ctrl.createEvaluation(req, res);
  assert.equal(res.statusCode, 201, "owned researchId accepted");
  const mine = Evaluation.store.find((e) => e.judgeId === "judge-a");
  ({ req, res, response } = makeReqRes(judge("judge-a"), { id: appRef, evaluationId: String(mine._id) }, {
    evaluation: {
      researchScores: [{ researchId: foreignId, researchScore: 3 }],
    },
  }));
  await ctrl.updateEvaluation(req, res);
  assert.equal(res.statusCode, 400, "foreign researchId rejected on update");
  assert.equal(response().code, "EVALUATION_RESEARCH_NOT_FOUND");
  assert.equal(mine.evaluation.councilApproved[0].researchScore, 4, "stored evaluation untouched after rejected update");
});
