process.env.JWT_SECRET ||= "test-secret";
process.env.PDF_PREWARM = "0";

const mongoose = require("mongoose");
const { forKey } = require("../../config/awardHints");

const AWARDS = [
  { key: "encouraging-human", sector: "encouraging", kind: "human", label: "التشجيعية - إنساني", hasEvaluation: true },
  { key: "encouraging-general", sector: "encouraging", kind: "general", label: "التشجيعية - علوم", hasEvaluation: true },
  { key: "appreciation-human", sector: "appreciation", kind: "human", label: "التقديرية - إنساني", hasEvaluation: true },
  { key: "appreciation-general", sector: "appreciation", kind: "general", label: "التقديرية - علوم", hasEvaluation: true },
  { key: "superiority-human", sector: "superiority", kind: "human", label: "التفوق - إنساني", hasEvaluation: true },
  { key: "superiority-general", sector: "superiority", kind: "general", label: "التفوق - علوم", hasEvaluation: true },
];

const SCIENTIFIC = {
  key: "scientificPublishing",
  label: "النشر العلمي",
  hasEvaluation: false,
};

const ALL_MODULES = [...AWARDS, SCIENTIFIC];

const loadAward = (meta) => {
  if (!meta.hasEvaluation) return { ...meta };
  const scoring = require(`../../utils/${meta.sector}/${meta.kind}/scoring`);
  const validators = require(`../../validators/${meta.sector}/${meta.kind}EvaluationValidators`);
  const appFactory = require(`../../controller/${meta.sector}/${meta.kind}/applicationFactory`);
  const evalFactory = require(`../../controller/${meta.sector}/${meta.kind}/evaluationFactory`);
  const hints = forKey(meta.sector, meta.kind);
  const createEvaluationSchema =
    validators.createEvaluationSchema ||
    validators.createAppreciationEvaluationSchema;
  return {
    ...meta,
    scoring,
    validators,
    createEvaluationSchema,
    appFactory,
    evalFactory,
    hints,
  };
};

const clone = (value) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));

const makeId = () => new mongoose.Types.ObjectId().toString();

const IDS = {
  app: makeId(),
  applicant: makeId(),
  judge1: makeId(),
  judge2: makeId(),
  admin: makeId(),
  award: makeId(),
  eval1: makeId(),
  eval2: makeId(),
};

const USERS = {
  applicant: { _id: IDS.applicant, role: "applicant", fullName: "متقدم تجريبي" },
  judge1: { _id: IDS.judge1, role: "judge", fullName: "محكم أول" },
  judge2: { _id: IDS.judge2, role: "judge", fullName: "محكم ثاني" },
  admin: { _id: IDS.admin, role: "admin", fullName: "مدير النظام" },
  supervisor: { _id: makeId(), role: "supervisor", fullName: "مشرف تجريبي" },
};

const JUDGE_1_SCORE = 60;
const JUDGE_2_SCORE = 80;
const EXPECTED_AVG = 70;

const makeApplicationFixture = (status) => ({
  _id: IDS.app,
  applicantId: IDS.applicant,
  awardId: IDS.award,
  status,
  judgmentIds: [IDS.judge1, IDS.judge2],
  judgmentsBy: [IDS.judge1, IDS.judge2],
  judgeProgress: [
    { judgeId: IDS.judge1, status: "finished" },
    { judgeId: IDS.judge2, status: "finished" },
  ],
  replacedJudges: [{ judge: IDS.judge2, finalScore: JUDGE_2_SCORE }],
  finalAvgScore: EXPECTED_AVG,
  finalScore: EXPECTED_AVG,
  internationalResearchEvaluation: [],
  councilApprovedResearch: [],
  scientificInternationalResearch: [],
  scientificActivity: {},
  attachments: {},
});

const makeEvaluationFixture = () => [
  {
    _id: IDS.eval1,
    application: IDS.app,
    judgeId: IDS.judge1,
    statusOfJudgment: "قيد المراجعة",
    evaluation: { finalScore: JUDGE_1_SCORE },
  },
  {
    _id: IDS.eval2,
    application: IDS.app,
    judgeId: IDS.judge2,
    statusOfJudgment: "قيد المراجعة",
    evaluation: { finalScore: JUDGE_2_SCORE },
  },
];

const matchesFilter = (doc, filter = {}) =>
  Object.entries(filter).every(([key, expected]) => {
    const actual = doc[key];
    if (expected && typeof expected === "object" && !Array.isArray(expected)) {
      if ("$ne" in expected) return String(actual) !== String(expected.$ne);
      return true;
    }
    if (Array.isArray(actual)) return actual.map(String).includes(String(expected));
    return String(actual) === String(expected);
  });

const makeApplicationModelStub = (apps) => ({
  findById: (id) => {
    const doc = apps.find((app) => String(app._id) === String(id)) || null;
    const chain = {
      populate() {
        return chain;
      },
      select() {
        return chain;
      },
      sort() {
        return chain;
      },
      lean: async () => (doc ? clone(doc) : null),
      then: (resolve, reject) => Promise.resolve(doc).then(resolve, reject),
    };
    return chain;
  },
  find: (filter = {}) => {
    const rows = () => apps.filter((app) => matchesFilter(app, filter)).map(clone);
    const chain = {
      populate() {
        return chain;
      },
      select() {
        return chain;
      },
      sort() {
        return chain;
      },
      lean: async () => rows(),
      then: (resolve, reject) => Promise.resolve(rows()).then(resolve, reject),
    };
    return chain;
  },
  countDocuments: async (filter = {}) =>
    apps.filter((app) => matchesFilter(app, filter)).length,
  updateOne: async (filter, update) => {
    const app = apps.find((entry) => String(entry._id) === String(filter._id));
    if (app && update && update.$set) Object.assign(app, update.$set);
    return { acknowledged: true, modifiedCount: app ? 1 : 0 };
  },
});

const makeEvaluationModelStub = (evaluations) => {
  const asDoc = (raw) => {
    if (!raw) return null;
    const doc = {
      ...raw,
      _id: raw._id || makeId(),
      save: async () => {
        const index = evaluations.findIndex((e) => String(e._id) === String(doc._id));
        if (index >= 0) evaluations[index] = doc;
        else evaluations.push(doc);
        return doc;
      },
    };
    return doc;
  };

  class EvaluationStub {
    constructor(data = {}) {
      Object.assign(this, data);
      this._id = data._id || makeId();
    }
    async save() {
      const index = evaluations.findIndex((e) => String(e._id) === String(this._id));
      if (index >= 0) evaluations[index] = this;
      else evaluations.push(this);
      return this;
    }
    static find(criteria = {}) {
      const rows = () =>
        evaluations.filter((e) => matchesFilter(e, criteria)).map(clone);
      const chain = {
        select() {
          return chain;
        },
        populate() {
          return chain;
        },
        sort() {
          return chain;
        },
        lean: async () => rows(),
        then: (resolve, reject) => Promise.resolve(rows()).then(resolve, reject),
      };
      return chain;
    }
    static findOne(criteria = {}) {
      const raw =
        evaluations.find((e) => matchesFilter(e, criteria)) || null;
      const doc = asDoc(raw);
      const chain = {
        select() {
          return chain;
        },
        populate() {
          return chain;
        },
        sort() {
          return chain;
        },
        lean: async () => (doc ? clone({ ...doc, save: undefined }) : null),
        then: (resolve, reject) => Promise.resolve(doc).then(resolve, reject),
      };
      return chain;
    }
    static async updateMany() {
      return { acknowledged: true, modifiedCount: 0 };
    }
    static async deleteOne() {
      return { acknowledged: true, deletedCount: 0 };
    }
    static async deleteMany() {
      return { acknowledged: true, deletedCount: 0 };
    }
  }
  EvaluationStub.store = evaluations;
  return EvaluationStub;
};

const withAttachmentStub = async (run) => {
  const Attachment = require("../../models/global/Attachment");
  const originalFind = Attachment.find;
  Attachment.find = () => {
    const chain = {
      select() {
        return chain;
      },
      lean: async () => [],
      then: (resolve, reject) => Promise.resolve([]).then(resolve, reject),
    };
    return chain;
  };
  try {
    return await run(Attachment);
  } finally {
    Attachment.find = originalFind;
  }
};

const makeReqRes = (user, params = {}, body = {}, query = {}) => {
  let response = null;
  const res = {
    statusCode: 200,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      response = payload;
      return payload;
    },
  };
  const req = { user, params, body, query, headers: {} };
  return { req, res, response: () => response };
};

const callHandler = async (handler, req) => {
  const ctx = makeReqRes(req.user, req.params, req.body, req.query);
  let error = null;
  const next = (err) => {
    error = err;
  };
  await handler(ctx.req, ctx.res, next);
  if (error) throw error;
  return { status: ctx.res.statusCode, body: ctx.response() };
};

const makeControllers = (award, apps, evaluations) => {
  const Application = makeApplicationModelStub(apps);
  const Evaluation = makeEvaluationModelStub(evaluations);
  const appCtrl = award.appFactory.createApplicationController({
    Application,
    Evaluation,
    statusValues: ["draft", "pending", "under_review", "evaluated", "finished"],
    requiredItemFiles: [],
    loggerModule: "test",
  });
  const evalCtrl = award.evalFactory.createEvaluationController({
    Application,
    Evaluation,
    normalizeEvaluation: (payload, application) =>
      award.scoring.normalizeEvaluation(payload, application, award.scoring),
    limits: award.scoring.limits,
    judgmentPendingStatus: "قيد المراجعة",
    loggerModule: "test",
  });
  return { Application, Evaluation, appCtrl, evalCtrl };
};

/**
 * يجمع كل الـ endpoints التي ترجع طلبًا أو تقييمات لنفس الطلب/الحالة.
 */
const collectVisibilityResponses = async (award, status) => {
  const app = makeApplicationFixture(status);
  const evaluations = makeEvaluationFixture();
  const { appCtrl, evalCtrl } = makeControllers(award, [app], evaluations);

  return withAttachmentStub(async () => {
    const out = {};

    out.applicantDetail = await callHandler(appCtrl.getApplication, {
      user: USERS.applicant,
      params: { id: IDS.app },
    });
    out.applicantList = await callHandler(appCtrl.getApplicationByUserId, {
      user: USERS.applicant,
      params: { userId: IDS.applicant },
    });
    out.applicantSummary = await callHandler(evalCtrl.getEvaluationSummary, {
      user: USERS.applicant,
      params: { id: IDS.app },
    });

    out.judgeDetail = await callHandler(appCtrl.getApplication, {
      user: USERS.judge1,
      params: { id: IDS.app },
    });
    out.judgeList = await callHandler(appCtrl.getJudgeApplications, {
      user: USERS.judge1,
      params: {},
    });
    out.judgeSummary = await callHandler(evalCtrl.getEvaluationSummary, {
      user: USERS.judge1,
      params: { id: IDS.app },
    });
    out.judgeMine = await callHandler(evalCtrl.getMyEvaluation, {
      user: USERS.judge1,
      params: { id: IDS.app },
    });

    out.adminDetail = await callHandler(appCtrl.getApplication, {
      user: USERS.admin,
      params: { id: IDS.app },
    });
    out.adminList = await callHandler(appCtrl.getAllApplications, {
      user: USERS.admin,
      params: {},
    });
    out.adminSummary = await callHandler(evalCtrl.getEvaluationSummary, {
      user: USERS.admin,
      params: { id: IDS.app },
    });
    out.adminEvaluations = await callHandler(evalCtrl.getAllEvaluations, {
      user: USERS.admin,
      params: { id: IDS.app },
    });

    return out;
  });
};

const hasValue = (obj, key) =>
  Boolean(obj) && obj[key] !== undefined && obj[key] !== null;

const hasOwn = (obj, key) =>
  Boolean(obj) && Object.prototype.hasOwnProperty.call(obj, key);

const listItemFor = (response, id) =>
  ((response && response.body && response.body.data) || []).find(
    (item) => String(item._id) === String(id),
  );

/** كل صفوف fieldScores المكتملة (كل بند وكل حقل بدرجته القصوى). */
const buildCompleteFieldScores = (hints) => {
  const rows = [];
  let expectedFinal = 0;
  const expectedSections = {};
  for (const section of hints.sections) expectedSections[section.key] = 0;

  for (const item of hints.allItems()) {
    const fields =
      Array.isArray(item.fields) && item.fields.length
        ? item.fields
        : [{ key: "score", label: "الدرجة", max: item.max }];
    for (const field of fields) {
      const score = field.max;
      rows.push({
        section: item.section,
        item: item.key,
        fieldKey: field.key,
        label: field.label,
        score,
      });
      expectedFinal += score;
      expectedSections[item.section] += score;
    }
  }

  return {
    rows,
    expectedFinal: Math.round(expectedFinal * 100) / 100,
    expectedSections: Object.fromEntries(
      Object.entries(expectedSections).map(([k, v]) => [
        k,
        Math.round(v * 100) / 100,
      ]),
    ),
  };
};

const buildOverMaxFieldScore = (hints) => {
  const item = hints.allItems()[0];
  const field =
    (Array.isArray(item.fields) && item.fields[0]) || {
      key: "score",
      max: item.max,
    };
  return {
    item,
    field,
    row: {
      section: item.section,
      item: item.key,
      fieldKey: field.key,
      label: field.label,
      score: field.max + 1,
    },
    max: field.max,
  };
};

module.exports = {
  AWARDS,
  SCIENTIFIC,
  ALL_MODULES,
  IDS,
  USERS,
  JUDGE_1_SCORE,
  JUDGE_2_SCORE,
  EXPECTED_AVG,
  loadAward,
  makeId,
  clone,
  makeApplicationFixture,
  makeEvaluationFixture,
  makeApplicationModelStub,
  makeEvaluationModelStub,
  makeControllers,
  makeReqRes,
  callHandler,
  collectVisibilityResponses,
  withAttachmentStub,
  hasValue,
  hasOwn,
  listItemFor,
  matchesFilter,
  buildCompleteFieldScores,
  buildOverMaxFieldScore,
};
