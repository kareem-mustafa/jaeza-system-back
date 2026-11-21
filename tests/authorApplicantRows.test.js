// Tests for applicant-row handling in researchAuthors:
//  - the applicant User id must never be validated/saved as an owned Author row;
//  - a sole applicant row still counts as "one author" during required validation;
//  - a foreign author still fails with AUTHOR_NOT_OWNED;
//  - GET /api/authors?ids=... only returns authors the viewer may read.

const { test, describe, afterEach } = require('node:test');
const assert = require('node:assert/strict');

const mongoose = require('mongoose');

const Application = require('../models/superiority/human/application');
const Author = require('../models/global/Author');
const Award = require('../models/global/Award');
const Attachment = require('../models/global/Attachment');
const Counter = require('../models/global/Counter');
const User = require('../models/global/User');
const Notification = require('../models/global/Notification');
const Grades = require('../models/superiority/human/grades');
const ScientificApplication = require('../models/scientificPublishing/Application');
const SuperiorityGeneralApplication = require('../models/superiority/general/application');
const AppreciationHumanApplication = require('../models/appreciation/human/application');
const AppreciationGeneralApplication = require('../models/appreciation/general/application');
const EncouragingHumanApplication = require('../models/encouraging/human/application');
const EncouragingGeneralApplication = require('../models/encouraging/general/application');

const {
  stripApplicantAuthors,
  dropApplicantFromAuthors,
} = require('../utils/academicRefs');
const {
  createApplication,
  updateApplication,
} = require('../controller/superiority/human/application');
const { getMyAuthors } = require('../controller/global/authors');

const APPLICANT_ID = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const FOREIGN_AUTHOR_ID = 'bbbbbbbbbbbbbbbbbbbbbbbb';
const OWN_AUTHOR_ID = 'cccccccccccccccccccccccc';
const AWARD_ID = 'dddddddddddddddddddddddd';

// ---------------------------------------------------------------------------
// Mock helpers
// ---------------------------------------------------------------------------
const mockRes = () => {
  const res = {
    statusCode: 200,
    jsonPayload: null,
  };
  res.status = (code) => {
    res.statusCode = code;
    return res;
  };
  res.json = (payload) => {
    res.jsonPayload = payload;
    return res;
  };
  return res;
};

const mockReq = (body = {}, user = { _id: APPLICANT_ID, role: 'applicant' }) => ({
  body,
  user,
  params: {},
  query: {},
  files: [],
  uploadedFiles: [],
  getRequestFiles: () => [],
});

/** Promise that also exposes `.exec()` so both `await lean()` and `lean().exec()` work. */
const promiseWithExec = (value) => {
  const promise = Promise.resolve(value);
  promise.exec = () => promise;
  return promise;
};

const chain = (resolve) => {
  const query = {
    select: () => query,
    populate: () => query,
    sort: () => query,
    skip: () => query,
    limit: () => query,
    lean: () => promiseWithExec(resolve()),
    exec: () => promiseWithExec(resolve()),
  };
  return query;
};

const savedInstances = [];

// Stubs that every create/update path touches.
const installModelStubs = ({ ownedIds = [], referencedIds = [] } = {}) => {
  const original = {
    awardFindById: Award.findById,
    attachmentFind: Attachment.find,
    attachmentBulkWrite: Attachment.bulkWrite,
    counterFindByIdAndUpdate: Counter.findByIdAndUpdate,
    applicationSave: Application.prototype.save,
    applicationPopulated: Application.prototype.populated,
    applicationPopulate: Application.prototype.populate,
    authorFind: Author.find,
    userFindById: User.findById,
    userFind: User.find,
    gradesFindOneAndUpdate: Grades.findOneAndUpdate,
    notificationCreate: Notification.create,
    notificationInsertMany: Notification.insertMany,
  };

  savedInstances.length = 0;

  Award.findById = () =>
    chain(() => ({
      _id: AWARD_ID,
      status: 'open',
      title: 'Award',
      type: { title: 'Award type' },
      category: { title: 'Award category' },
    }));
  Attachment.find = () => chain(() => []);
  Attachment.bulkWrite = async () => ({ ok: 1 });
  Counter.findByIdAndUpdate = async () => ({ seq: 1 });

  Application.prototype.save = async function save() {
    savedInstances.push(this);
    return this;
  };
  Application.prototype.populated = function populated() {
    return true;
  };
  Application.prototype.populate = async function populate() {
    return this;
  };

  Author.find = (filter = {}) => {
    const requested = filter._id?.$in;
    if (filter.owner) {
      const docs = ownedIds
        .filter((id) => !requested || requested.includes(id))
        .map((_id) => ({ _id, email: '' }));
      return chain(() => docs);
    }
    const docs = (requested || [])
      .filter((id) => ownedIds.includes(id) || referencedIds.includes(id))
      .map((_id) => ({ _id, nameAr: `Author ${_id.slice(-4)}`, nameEn: '' }));
    return chain(() => docs);
  };

  User.findById = () => chain(() => ({ _id: APPLICANT_ID, fullName: 'Applicant' }));
  User.find = () => chain(() => []);
  Grades.findOneAndUpdate = async () => ({});
  Notification.create = async () => ({});
  Notification.insertMany = async () => [];

  return () => {
    Award.findById = original.awardFindById;
    Attachment.find = original.attachmentFind;
    Attachment.bulkWrite = original.attachmentBulkWrite;
    Counter.findByIdAndUpdate = original.counterFindByIdAndUpdate;
    Application.prototype.save = original.applicationSave;
    Application.prototype.populated = original.applicationPopulated;
    Application.prototype.populate = original.applicationPopulate;
    Author.find = original.authorFind;
    User.findById = original.userFindById;
    User.find = original.userFind;
    Grades.findOneAndUpdate = original.gradesFindOneAndUpdate;
    Notification.create = original.notificationCreate;
    Notification.insertMany = original.notificationInsertMany;
  };
};

let restoreStubs = null;
afterEach(() => {
  if (restoreStubs) {
    restoreStubs();
    restoreStubs = null;
  }
});

const completeDraftEntry = (researchAuthors) => ({
  researchTitle: 'Research title',
  researchUrl: 'https://example.com/research',
  journalTitle: 'Journal title',
  journalUrl: 'https://example.com/journal',
  journal_ISSN: '1234-5678',
  journalRole: 'researcher',
  publishDate: '2026-01-15',
  DOIFactor: '10.1000/xyz',
  impactFactor: 1.5,
  pageCountFrom: '10',
  pageCountTo: '20',
  quartile: 'q1',
  researcherRole: 'first',
  researchAuthors,
});

// ---------------------------------------------------------------------------
// Pure helpers
// ---------------------------------------------------------------------------
describe('academicRefs applicant stripping', () => {
  test('stripApplicantAuthors removes isApplicant rows and the applicant User id', () => {
    const authors = [
      { _id: APPLICANT_ID, nameAr: 'Applicant', isApplicant: true },
      { _id: OWN_AUTHOR_ID, nameAr: 'Own author' },
      APPLICANT_ID,
    ];

    assert.deepEqual(
      stripApplicantAuthors(authors, APPLICANT_ID, { _id: APPLICANT_ID }),
      [{ _id: OWN_AUTHOR_ID, nameAr: 'Own author' }],
    );
  });

  test('dropApplicantFromAuthors mutates only researchAuthors arrays', () => {
    const entries = [
      { researchAuthors: [APPLICANT_ID, OWN_AUTHOR_ID], researchTitle: 'A' },
      { researchTitle: 'B' },
    ];

    dropApplicantFromAuthors(entries, APPLICANT_ID, { _id: APPLICANT_ID });

    assert.deepEqual(entries[0].researchAuthors, [OWN_AUTHOR_ID]);
    assert.equal(entries[1].researchAuthors, undefined);
  });
});

// ---------------------------------------------------------------------------
// createApplication
// ---------------------------------------------------------------------------
describe('human createApplication with applicant author rows', () => {
  test('draft create accepts the applicant row and saves it stripped', async () => {
    restoreStubs = installModelStubs({ ownedIds: [] });

    const req = mockReq({
      awardId: AWARD_ID,
      status: 'draft',
      internationalResearchEvaluation: [
        completeDraftEntry([APPLICANT_ID]),
      ],
    });
    const res = mockRes();

    await createApplication(req, res, (err) => {
      throw err;
    });

    assert.equal(res.statusCode, 201, JSON.stringify(res.jsonPayload));
    assert.equal(savedInstances.length, 1, 'application must be saved once');
    assert.deepEqual(
      savedInstances[0].internationalResearchEvaluation[0].researchAuthors,
      [],
      'applicant User id must not be persisted as a research author',
    );
    assert.equal(savedInstances[0].applicantId.toString(), APPLICANT_ID);
  });

  test('draft create still rejects a foreign author with AUTHOR_NOT_OWNED', async () => {
    restoreStubs = installModelStubs({ ownedIds: [] });

    const req = mockReq({
      awardId: AWARD_ID,
      status: 'draft',
      internationalResearchEvaluation: [
        completeDraftEntry([APPLICANT_ID, FOREIGN_AUTHOR_ID]),
      ],
    });
    const res = mockRes();

    await createApplication(req, res, (err) => {
      throw err;
    });

    assert.equal(res.statusCode, 400);
    assert.equal(res.jsonPayload.code, 'INCOMPLETE_PENDING');
    assert.ok(
      (res.jsonPayload.errors || []).some((error) => error.code === 'AUTHOR_NOT_OWNED'),
      'foreign author must fail ownership validation',
    );
    assert.equal(savedInstances.length, 0);
  });

  test('pending create counts a sole applicant row as one author (required validation runs first)', async () => {
    restoreStubs = installModelStubs({ ownedIds: [] });

    const req = mockReq({
      awardId: AWARD_ID,
      status: 'pending',
      internationalResearchEvaluation: [
        completeDraftEntry([APPLICANT_ID]),
      ],
    });
    const res = mockRes();

    await createApplication(req, res, (err) => {
      throw err;
    });

    assert.equal(res.statusCode, 201, JSON.stringify(res.jsonPayload));
    const saved = savedInstances[0];
    assert.ok(saved, 'application must be saved');
    assert.equal(saved.status, 'pending');
    assert.deepEqual(
      saved.internationalResearchEvaluation[0].researchAuthors,
      [],
      'applicant row must be stripped before saving',
    );
  });
});

// ---------------------------------------------------------------------------
// updateApplication
// ---------------------------------------------------------------------------
describe('human updateApplication with applicant author rows', () => {
  const existingDraft = (researchAuthors) => {
    const application = new Application({
      _id: new mongoose.Types.ObjectId('eeeeeeeeeeeeeeeeeeeeeeee'),
      awardId: AWARD_ID,
      applicantId: APPLICANT_ID,
      status: 'draft',
      internationalResearchEvaluation: [
        {
          _id: new mongoose.Types.ObjectId('ffffffffffffffffffffffff'),
          researchTitle: 'Old title',
          researchAuthors,
        },
      ],
    });
    return application;
  };

  test('draft update accepts the applicant row and saves it stripped', async () => {
    restoreStubs = installModelStubs({ ownedIds: [] });
    const application = existingDraft([APPLICANT_ID]);
    const req = mockReq(
      {
        status: 'draft',
        internationalResearchEvaluation: [
          { ...completeDraftEntry([APPLICANT_ID]), _id: String(application.internationalResearchEvaluation[0]._id) },
        ],
      },
      { _id: APPLICANT_ID, role: 'applicant' },
    );
    req._existingApplication = application;
    const res = mockRes();

    await updateApplication(req, res, (err) => {
      throw err;
    });

    assert.equal(res.statusCode, 200, JSON.stringify(res.jsonPayload));
    assert.deepEqual(
      application.internationalResearchEvaluation[0].researchAuthors,
      [],
    );
  });

  test('draft update still rejects a foreign author with AUTHOR_NOT_OWNED', async () => {
    restoreStubs = installModelStubs({ ownedIds: [] });
    const application = existingDraft([APPLICANT_ID]);
    const req = mockReq(
      {
        status: 'draft',
        internationalResearchEvaluation: [
          {
            ...completeDraftEntry([APPLICANT_ID, FOREIGN_AUTHOR_ID]),
            _id: String(application.internationalResearchEvaluation[0]._id),
          },
        ],
      },
      { _id: APPLICANT_ID, role: 'applicant' },
    );
    req._existingApplication = application;
    const res = mockRes();

    await updateApplication(req, res, (err) => {
      throw err;
    });

    assert.equal(res.statusCode, 400);
    assert.ok(
      (res.jsonPayload.errors || []).some((error) => error.code === 'AUTHOR_NOT_OWNED'),
    );
  });
});

// ---------------------------------------------------------------------------
// GET /api/authors?ids=...
// ---------------------------------------------------------------------------
describe('authors by-ids lookup', () => {
  const ALL_MODELS = [
    ScientificApplication,
    Application,
    SuperiorityGeneralApplication,
    AppreciationHumanApplication,
    AppreciationGeneralApplication,
    EncouragingHumanApplication,
    EncouragingGeneralApplication,
  ];

  const installApplicationFindStubs = (referenced = []) => {
    const originals = ALL_MODELS.map((model) => model.find);
    for (const model of ALL_MODELS) {
      model.find = () =>
        chain(() => [
          {
            internationalResearchEvaluation: [
              {
                researchAuthors: referenced.map((_id) => ({ _id })),
              },
            ],
            councilApprovedResearch: [],
          },
        ]);
    }
    return () => {
      ALL_MODELS.forEach((model, idx) => {
        model.find = originals[idx];
      });
    };
  };

  test('owner can look up their own authors by id', async () => {
    const restoreApps = installApplicationFindStubs();
    const restoreModels = installModelStubs({ ownedIds: [OWN_AUTHOR_ID] });
    try {
      const req = mockReq({}, { _id: APPLICANT_ID, role: 'applicant' });
      req.query = { ids: OWN_AUTHOR_ID };

      const res = mockRes();
      await getMyAuthors(req, res, (err) => {
        throw err;
      });

      assert.equal(res.statusCode, 200);
      assert.deepEqual(res.jsonPayload.data, [
        { _id: OWN_AUTHOR_ID, nameAr: 'Author cccc', nameEn: '' },
      ]);
    } finally {
      restoreApps();
      restoreModels();
    }
  });

  test('owner cannot look up a foreign author by id', async () => {
    const restoreApps = installApplicationFindStubs();
    const restoreModels = installModelStubs({ ownedIds: [OWN_AUTHOR_ID] });
    try {
      const req = mockReq({}, { _id: APPLICANT_ID, role: 'applicant' });
      req.query = { ids: FOREIGN_AUTHOR_ID };

      const res = mockRes();
      await getMyAuthors(req, res, (err) => {
        throw err;
      });

      assert.equal(res.statusCode, 200);
      assert.deepEqual(res.jsonPayload.data, []);
    } finally {
      restoreApps();
      restoreModels();
    }
  });

  test('admin can find a foreign author referenced by a non-draft application', async () => {
    const restoreApps = installApplicationFindStubs([FOREIGN_AUTHOR_ID]);
    const restoreModels = installModelStubs({
      ownedIds: [],
      referencedIds: [FOREIGN_AUTHOR_ID],
    });
    try {
      const req = mockReq({}, { _id: '999999999999999999999999', role: 'admin' });
      req.query = { ids: FOREIGN_AUTHOR_ID };

      const res = mockRes();
      await getMyAuthors(req, res, (err) => {
        throw err;
      });

      assert.equal(res.statusCode, 200);
      assert.deepEqual(res.jsonPayload.data, [
        { _id: FOREIGN_AUTHOR_ID, nameAr: 'Author bbbb', nameEn: '' },
      ]);
    } finally {
      restoreApps();
      restoreModels();
    }
  });

  test('rejects invalid author ids', async () => {
    const restoreModels = installModelStubs();
    try {
      const req = mockReq({}, { _id: APPLICANT_ID, role: 'applicant' });
      req.query = { ids: 'not-an-object-id' };

      const res = mockRes();
      await getMyAuthors(req, res, (err) => {
        throw err;
      });

      assert.equal(res.statusCode, 400);
      assert.equal(res.jsonPayload.code, 'INVALID_ID');
    } finally {
      restoreModels();
    }
  });
});
