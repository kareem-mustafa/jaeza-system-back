// Regression tests for PATCH /api/superiority/human/applications/:id/judges/me/start
//
// Root cause covered here: the human-sector application schema was missing
// `judgeProgress`, so `application.judgeProgress.push(...)` threw a TypeError
// and the endpoint answered 500 INTERNAL_ERROR.
//
// Run: node --test tests/
//
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';

const { test, describe, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const fs = require('node:fs');
const path = require('node:path');

const Application = require('../models/superiority/human/application');
const Attachment = require('../models/global/Attachment');
const { startJudging } = require('../controller/superiority/human/application');
const { allowRoles } = require('../middleware/auth');
const { COMMUNITY_ACTIVITY_TITLES, COMMUNITY_ACTIVITY_TITLE_ENUM } = require('../utils/communityActivities');

const APP_ID = new mongoose.Types.ObjectId('6adc9da9d6919f77c5347d06');
const JUDGE_ID = new mongoose.Types.ObjectId('6ac3c27fc453f1db50cb714b');
const OTHER_JUDGE_ID = new mongoose.Types.ObjectId('6ac3c27fc453f1db50cb714c');
const APPLICANT_ID = new mongoose.Types.ObjectId('6ac3c23ec453f1db50cb7149');
const AWARD_ID = new mongoose.Types.ObjectId('6acfaa06b23436f3e01d07de');

function makeRes() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

function makeReq({ id = String(APP_ID), userId = JUDGE_ID, role = 'judge' } = {}) {
  return {
    params: { id },
    user: { _id: userId, role },
  };
}

// Hydrate from a plain object shaped like the legacy documents already in
// MongoDB (no judgeProgress / replacedJudges / statusReason keys).
function makeApplication(overrides = {}) {
  const doc = Application.hydrate({
    _id: APP_ID,
    applicantId: APPLICANT_ID,
    awardId: AWARD_ID,
    judgmentIds: [JUDGE_ID],
    judgmentsBy: [],
    status: 'pending',
    ...overrides,
  });
  doc.__saveCalls = 0;
  doc.save = async function saveStub() {
    this.__saveCalls += 1;
    return this;
  };
  doc.populated = () => true; // skip populated() queries in the response shaper
  return doc;
}

let originalFindById;
let originalAttachmentFind;

beforeEach(() => {
  originalFindById = Application.findById;
  originalAttachmentFind = Attachment.find;
  Attachment.find = () => ({ lean: async () => [] });
});

afterEach(() => {
  Application.findById = originalFindById;
  Attachment.find = originalAttachmentFind;
});

describe('Superiority human application schema (start judging contract)', () => {
  test('schema declares judgeProgress, replacedJudges and statusReason', () => {
    assert.ok(Application.schema.paths.judgeProgress, 'judgeProgress path must exist');
    assert.ok(Application.schema.paths.replacedJudges, 'replacedJudges path must exist');
    assert.ok(Application.schema.paths.statusReason, 'statusReason path must exist');
    assert.equal(Application.schema.paths.judgeProgress.instance, 'Array');
  });

  test('legacy document without judgeProgress hydrates with an empty array', () => {
    const doc = Application.hydrate({ _id: APP_ID, status: 'pending', judgmentIds: [JUDGE_ID] });
    assert.equal(Array.isArray(doc.judgeProgress), true);
    assert.equal(doc.judgeProgress.length, 0);
  });

  test('canonical community activity title is valid and validates cleanly', () => {
    // الصياغة الرسمية الجديدة من الـrubric، والقديمة تبقى مسموحة في الـenum للطلبات المحفوظة.
    const canonical = 'المشاركة في الأعمال الإنشائية';
    const legacy = 'مشاركة في أعمال إنسانية';
    assert.ok(COMMUNITY_ACTIVITY_TITLES.includes(canonical));
    assert.ok(!COMMUNITY_ACTIVITY_TITLES.includes(legacy));
    assert.ok(COMMUNITY_ACTIVITY_TITLE_ENUM.includes(legacy));

    const doc = new Application({
      status: 'pending',
      applicantId: APPLICANT_ID,
      awardId: AWARD_ID,
      judgmentIds: [JUDGE_ID],
      scientificActivity: {
        communityActivities: [{ title: [canonical], count: 1 }],
      },
    });
    assert.equal(doc.validateSync(), undefined);
  });

  test('human seed script no longer writes the retired community activity title', () => {
    const seed = fs.readFileSync(
      path.join(__dirname, '..', 'scripts', 'seedHumanTestData.js'),
      'utf8',
    );
    assert.equal(seed.includes('مشاركة في أعمال إنشائية'), false);
    assert.ok(seed.includes('مشاركة في أعمال إنسانية'));
  });
});

describe('PATCH /:id/judges/me/start', () => {
  test('valid assigned judge starts judging (no 500 on legacy docs)', async () => {
    const doc = makeApplication();
    Application.findById = async () => doc;

    const res = makeRes();
    await startJudging(makeReq(), res, () => {
      throw new Error('next() must not be called on success');
    });

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.success, true);
    assert.equal(doc.__saveCalls, 1);
    assert.equal(doc.judgeProgress.length, 1);
    assert.equal(String(doc.judgeProgress[0].judgeId), String(JUDGE_ID));
    assert.equal(doc.judgeProgress[0].status, 'started');
    assert.ok(doc.judgeProgress[0].startedAt instanceof Date);
  });

  test('application not found returns 404 (not 500)', async () => {
    Application.findById = async () => null;

    const res = makeRes();
    await startJudging(makeReq(), res, () => {
      throw new Error('next() must not be called for a handled 404');
    });

    assert.equal(res.statusCode, 404);
    assert.equal(res.body.success, false);
    assert.equal(res.body.code, 'APPLICATION_NOT_FOUND');
  });

  test('invalid application id returns 400 (not 500)', async () => {
    const res = makeRes();
    await startJudging(makeReq({ id: 'not-an-object-id' }), res, () => {
      throw new Error('next() must not be called for a handled 400');
    });

    assert.equal(res.statusCode, 400);
    assert.equal(res.body.code, 'INVALID_ID');
  });

  test('user who is not the assigned judge gets 403 and nothing is saved', async () => {
    const doc = makeApplication({ judgmentIds: [OTHER_JUDGE_ID] });
    Application.findById = async () => doc;

    const res = makeRes();
    await startJudging(makeReq(), res, () => {
      throw new Error('next() must not be called for a handled 403');
    });

    assert.equal(res.statusCode, 403);
    assert.equal(res.body.code, 'NOT_ASSIGNED_JUDGE');
    assert.equal(doc.__saveCalls, 0);
  });

  test('judge assignment missing (empty judgmentIds) gets 403, not 500', async () => {
    const doc = makeApplication({ judgmentIds: [] });
    Application.findById = async () => doc;

    const res = makeRes();
    await startJudging(makeReq(), res, () => {
      throw new Error('next() must not be called for a handled 403');
    });

    assert.equal(res.statusCode, 403);
    assert.equal(res.body.code, 'NOT_ASSIGNED_JUDGE');
    assert.equal(doc.__saveCalls, 0);
  });

  test('draft application cannot be judged', async () => {
    const doc = makeApplication({ status: 'draft' });
    Application.findById = async () => doc;

    const res = makeRes();
    await startJudging(makeReq(), res, () => {
      throw new Error('next() must not be called for a handled 400');
    });

    assert.equal(res.statusCode, 400);
    assert.equal(res.body.code, 'CANNOT_JUDGE_DRAFT');
    assert.equal(doc.__saveCalls, 0);
  });

  test('judge who already started gets JUDGING_ALREADY_STARTED', async () => {
    const doc = makeApplication({
      judgeProgress: [
        { judgeId: JUDGE_ID, status: 'started', startedAt: new Date(), finishedAt: null },
      ],
    });
    Application.findById = async () => doc;

    const res = makeRes();
    await startJudging(makeReq(), res, () => {
      throw new Error('next() must not be called for a handled 400');
    });

    assert.equal(res.statusCode, 400);
    assert.equal(res.body.code, 'JUDGING_ALREADY_STARTED');
    assert.equal(doc.__saveCalls, 0);
  });

  test('judge who already finished gets JUDGING_ALREADY_FINISHED', async () => {
    const doc = makeApplication({
      judgeProgress: [
        {
          judgeId: JUDGE_ID,
          status: 'finished',
          startedAt: new Date(),
          finishedAt: new Date(),
        },
      ],
    });
    Application.findById = async () => doc;

    const res = makeRes();
    await startJudging(makeReq(), res, () => {
      throw new Error('next() must not be called for a handled 400');
    });

    assert.equal(res.statusCode, 400);
    assert.equal(res.body.code, 'JUDGING_ALREADY_FINISHED');
    assert.equal(doc.__saveCalls, 0);
  });

  test('database exception is propagated to the error middleware (stays a 500)', async () => {
    const dbError = new Error('connection terminated unexpectedly');
    Application.findById = async () => {
      throw dbError;
    };

    const res = makeRes();
    let received;
    await startJudging(makeReq(), res, (err) => {
      received = err;
    });

    assert.equal(received, dbError, 'the real error must reach the error handler');
    assert.equal(res.body, null, 'no fake success/500 body from the controller');
  });
});

describe('authorization for /judges/me/start (route middleware)', () => {
  const runAllowRoles = (user) => {
    const res = makeRes();
    let passed = false;
    allowRoles('judge')({ user }, res, () => {
      passed = true;
    });
    return { res, passed };
  };

  test('judge role passes through', () => {
    const { passed } = runAllowRoles({ _id: JUDGE_ID, role: 'judge' });
    assert.equal(passed, true);
  });

  test('non-judge role is rejected with 403, not 500', () => {
    const { res, passed } = runAllowRoles({ _id: APPLICANT_ID, role: 'applicant' });
    assert.equal(passed, false);
    assert.equal(res.statusCode, 403);
    assert.equal(res.body.code, 'FORBIDDEN');
  });
});
