process.env.JWT_SECRET ||= "test-secret";
process.env.PDF_PREWARM = "0";

// اختبار مسار التعديل (PUT) لجائزة التشجيعية — القطاع العلمي:
// حفظ المسودة يجب أن يمرّ بدون فحوصات التقديم (حتى لو كانت ناقصة أو بلا أبحاث)،
// بينما التقديم النهائي لازم يفشل بأخطاء حقول واضحة، والطلب المكتمل ينجح.
const assert = require("node:assert/strict");
const { test, before, after } = require("node:test");

const Attachment = require("../../models/global/Attachment");
const Award = require("../../models/global/Award");
const User = require("../../models/global/User");
const { createApplicationController } = require("../../controller/encouraging/general/applicationFactory");

const awardId = "507f1f77bcf86cd799439011";
const applicantId = "507f191e810c19729de860ea";
const applicationId = "507f1f77bcf86cd799439012";

// موديلات قاعدة البيانات تُستبدل هنا لأن مسار التعديل لا يحتاج DB حقيقية للاختبار.
const originalAttachmentFind = Attachment.find;
const originalAwardFindById = Award.findById;
const originalUserFind = User.find;
const originalUserFindById = User.findById;

before(() => {
  Attachment.find = () => ({
    // getAttachmentDocs: await Attachment.find(...).lean()
    lean: () => {
      const rows = [];
      // createRestorer: Attachment.find(...).lean().exec().catch(...)
      rows.exec = () => Promise.resolve([]);
      return rows;
    },
  });
  Attachment.bulkWrite = async () => ({});
  Attachment.deleteMany = async () => ({});
  Award.findById = () => {
    const query = {
      select: () => query,
      populate: () => query,
      lean: () => query,
      exec: async () => ({
        _id: awardId,
        status: "open",
        title: "الجائزة التشجيعية",
        type: { title: "العلوم التطبيقية" },
        category: { title: "الفئة الأولى" },
      }),
    };
    return query;
  };
  // إشعارات الخلفية بعد التقديم: بلا قاعدة بيانات ولا مستخدمين.
  User.findById = () => ({ select: () => ({ lean: async () => ({ fullName: "متقدم" }) }) });
  User.find = () => ({ select: () => ({ lean: async () => [] }) });
});

after(() => {
  Attachment.find = originalAttachmentFind;
  Award.findById = originalAwardFindById;
  User.find = originalUserFind;
  User.findById = originalUserFindById;
});

const fakeEvaluation = {
  find: () => ({ select: () => ({ lean: async () => [] }) }),
};

const controller = createApplicationController({
  Application: {},
  Evaluation: fakeEvaluation,
  statusValues: [],
  requiredItemFiles: [],
  strictResearchFields: false,
  roleAwareStatuses: true,
});

const completeResearch = {
  title: "بحث مكتمل",
  journalName: "مجلة علمية",
  publicationYear: 2024,
  quartile: "Q1",
  applicantRole: "باحث رئيسي",
};

const makeApplication = (overrides = {}) => {
  const application = {
    _id: applicationId,
    awardId,
    applicantId,
    status: "draft",
    referenceCode: null,
    researches: [],
    internationalPublishing: {},
    scientificActivity: { communityActivities: [] },
    statusHistory: [],
    saved: 0,
    markModified() {},
    populated() {
      return true;
    },
    async populate() {},
    async save() {
      this.saved += 1;
      return this;
    },
    toObject() {
      return {
        _id: this._id,
        awardId: this.awardId,
        applicantId: this.applicantId,
        status: this.status,
        referenceCode: this.referenceCode,
        researches: this.researches.map((entry) => ({ ...entry })),
        internationalPublishing: { ...this.internationalPublishing },
        scientificActivity: JSON.parse(JSON.stringify(this.scientificActivity)),
        statusHistory: [...this.statusHistory],
      };
    },
    ...overrides,
  };
  return application;
};

const runUpdate = async (application, body) => {
  const req = {
    user: { _id: applicantId, role: "applicant" },
    body,
    files: [],
    params: { id: applicationId },
    _existingApplication: application,
  };
  const res = {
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
  let nextError = null;
  await controller.updateApplication(req, res, (err) => {
    nextError = err;
  });
  if (nextError) throw nextError;
  return res;
};

test("حفظ مسودة فارغة (بلا researches) ينجح ويحافظ على draft", async () => {
  const application = makeApplication();
  const res = await runUpdate(application, { status: "draft" });

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.success, true);
  assert.equal(res.body.data.status, "draft");
  assert.equal(application.status, "draft");
  assert.equal(application.saved, 1);
});

test("حفظ مسودة ناقصة يقبل الحقول الناقصة ويسترجعها كما أُرسلت", async () => {
  const application = makeApplication();
  const incomplete = { ...completeResearch, journalName: "" };
  delete incomplete.publicationYear;

  const res = await runUpdate(application, {
    status: "draft",
    researches: [incomplete],
  });

  assert.equal(res.statusCode, 200, JSON.stringify(res.body));
  assert.equal(res.body.data.status, "draft");
  // الاسترجاع (نفس شكل GET) يحتفظ بالبحث الناقص كما هو.
  assert.equal(res.body.data.researches.length, 1);
  assert.equal(res.body.data.researches[0].title, "بحث مكتمل");
  assert.equal(res.body.data.researches[0].journalName, "");
  assert.equal("publicationYear" in res.body.data.researches[0], false);
});

test("التقديم النهائي بلا أبحاث يُرفض بأخطاء حقول مفصّلة", async () => {
  const application = makeApplication();
  const res = await runUpdate(application, { status: "pending", researches: [] });

  assert.equal(res.statusCode, 400);
  assert.equal(res.body.success, false);
  assert.equal(res.body.code, "INCOMPLETE_PENDING");
  assert.ok(res.body.message, "رسالة عربية عامة مطلوبة");
  assert.ok(res.body.hint, "تلميح عام مطلوب");
  assert.ok(Array.isArray(res.body.errors) && res.body.errors.length > 0);

  const entryError = res.body.errors.find(
    (err) => err.code === "AT_LEAST_ONE_ENTRY" && err.field === "researches",
  );
  assert.ok(entryError, "لازم يظهر خطأ AT_LEAST_ONE_ENTRY على researches");
  assert.ok(entryError.message);
  assert.ok(entryError.hint);
  assert.ok(res.body.errorsByField?.researches);
  // لم يُحفظ الطلب، والرد لا يحتوي بيانات طلب محفوظة.
  assert.equal(application.saved, 0);
  assert.equal(res.body.data, undefined);
});

test("التقديم النهائي ببحث مكتمل ينجح ويصبح pending", async () => {
  const application = makeApplication({ referenceCode: "EGA-2026-0001" });
  const res = await runUpdate(application, {
    status: "pending",
    researches: [completeResearch],
  });

  assert.equal(res.statusCode, 200, JSON.stringify(res.body));
  assert.equal(res.body.success, true);
  assert.equal(res.body.data.status, "pending");
  assert.equal(application.status, "pending");
  assert.equal(application.saved >= 1, true);
});

/** بحث محفوظ مسبقًا: prepareEntries يستدعي toObject() على العنصر القديم. */
const savedEntry = (overrides = {}) => {
  const data = {
    _id: "507f1f77bcf86cd799439021",
    title: "بحث قديم",
    journalName: "مجلة قديمة",
    publicationYear: 2020,
    quartile: "q2",
    applicantRole: "other",
    attachments: {},
    ...overrides,
  };
  return {
    ...data,
    toObject: () => ({ ...data, attachments: { ...(data.attachments || {}) } }),
  };
};

test("تحديث مسودة يحافظ على _id البحث ويحفظ حقول Z1 كما أُرسلت", async () => {
  const existing = savedEntry();
  const application = makeApplication({ researches: [existing] });

  const res = await runUpdate(application, {
    status: "draft",
    researches: [
      {
        _id: existing._id,
        title: "عنوان محدّث",
        journalName: "مجلة محدّثة",
        publicationYear: 2023,
        quartile: "q3",
        applicantRole: "first_author",
      },
    ],
  });

  assert.equal(res.statusCode, 200, JSON.stringify(res.body));
  assert.equal(res.body.data.researches.length, 1);
  assert.equal(res.body.data.researches[0]._id, existing._id);
  assert.equal(res.body.data.researches[0].title, "عنوان محدّث");
  assert.equal(res.body.data.researches[0].journalName, "مجلة محدّثة");
  assert.equal(res.body.data.researches[0].publicationYear, 2023);
  assert.equal(res.body.data.researches[0].quartile, "q3");
  assert.equal(res.body.data.researches[0].applicantRole, "first_author");
});

test("حذف مرفق بحث محفوظ يُرسل كـ remove فيُزال ويبقى الباقي", async () => {
  const existing = savedEntry({
    attachments: { journalFile: "/old.pdf", other: "/keep.pdf" },
  });
  const application = makeApplication({ researches: [existing] });

  const res = await runUpdate(application, {
    status: "draft",
    researches: [
      {
        _id: existing._id,
        title: "بحث قديم",
        attachments: { journalFile: "remove" },
      },
    ],
  });

  assert.equal(res.statusCode, 200, JSON.stringify(res.body));
  assert.deepEqual(res.body.data.researches[0].attachments, {
    other: "/keep.pdf",
  });
});

test("isOrganizing يُحفظ بينما isParticipatingConference و isUni تُستبعد", async () => {
  const application = makeApplication();

  const res = await runUpdate(application, {
    status: "draft",
    scientificActivity: {
      conferenceParticipation: {
        isOrganizing: { active: true, count: 2 },
      },
      fundedResearch: {
        isMain: { active: true, count: 1 },
      },
    },
  });

  assert.equal(res.statusCode, 200, JSON.stringify(res.body));
  const sa = res.body.data.scientificActivity;
  assert.equal(sa.conferenceParticipation.isOrganizing.active, true);
  assert.equal(sa.conferenceParticipation.isOrganizing.count, 2);
  assert.equal(sa.fundedResearch.isMain.active, true);
});

test("مخطط التحديث يستبعد الحقول غير المعروفة isParticipatingConference و isUni", async () => {
  const {
    buildStatusAwareValidators,
  } = require("../../validators/encouraging/general/applicationValidators");
  const { updateGeneralApplicationSchema } = buildStatusAwareValidators({
    role: "applicant",
  });

  const parsed = await updateGeneralApplicationSchema.safeParseAsync({
    status: "draft",
    scientificActivity: {
      conferenceParticipation: {
        isOrganizing: { active: true, count: 2 },
        isParticipatingConference: { active: true, count: 5 },
      },
      fundedResearch: {
        isMain: { active: true, count: 1 },
        isUni: { active: true, count: 3 },
      },
    },
  });

  assert.equal(parsed.success, true, JSON.stringify(parsed.error?.issues));
  const cp = parsed.data.scientificActivity.conferenceParticipation;
  const fr = parsed.data.scientificActivity.fundedResearch;
  assert.equal(cp.isOrganizing.active, true);
  assert.equal("isParticipatingConference" in cp, false);
  assert.equal("isUni" in fr, false);
});

test("تحديث مسودة يحافظ على _id وملف عنصر النشاط العلمي", async () => {
  const itemId = "507f1f77bcf86cd799439041";
  const imageUrl = "/uploads/encouraging/general/tmp-5061-مؤلف علمي 1.png";
  const application = makeApplication({
    scientificActivity: {
      publishedWorks: [
        {
          _id: itemId,
          scope: "international",
          publishingHousesName: "جهة النشر",
          publisherName: "الناشر",
          publishYear: 2020,
          image: imageUrl,
        },
      ],
    },
  });

  const originalFind = Attachment.find;
  const originalBulkWrite = Attachment.bulkWrite;
  const operations = [];
  const attachment = {
    _id: "507f1f77bcf86cd799439042",
    applicationId,
    journalEntryId: null,
    itemType: "publishedWorks",
    itemId,
    category: "image",
    url: imageUrl,
    fileName: "file.png",
    originalName: "file.png",
    mimeType: "image/png",
  };
  const rows = [attachment];
  rows.exec = () => Promise.resolve(rows);
  Attachment.find = () => ({ lean: () => rows });
  Attachment.bulkWrite = async (ops) => {
    operations.push(...ops);
    return {};
  };

  try {
    const res = await runUpdate(application, {
      status: "draft",
      scientificActivity: {
        publishedWorks: [
          {
            scope: "international",
            publishingHousesName: "جهة النشر",
            publisherName: "الناشر",
            publishYear: 2020,
          },
        ],
      },
    });

    assert.equal(res.statusCode, 200, JSON.stringify(res.body));
    const work = application.scientificActivity.publishedWorks[0];
    assert.equal(String(work._id), itemId);
    assert.equal(work.image, imageUrl);

    // حفظ ثانٍ في نفس الجلسة (قبل إعادة التحميل) لا يغيّر الهوية ولا يحذف الملف.
    const res2 = await runUpdate(application, {
      status: "draft",
      scientificActivity: {
        publishedWorks: [
          {
            scope: "international",
            publishingHousesName: "جهة النشر",
            publisherName: "الناشر",
            publishYear: 2020,
          },
        ],
      },
    });
    assert.equal(res2.statusCode, 200, JSON.stringify(res2.body));
    const work2 = application.scientificActivity.publishedWorks[0];
    assert.equal(String(work2._id), itemId);
    assert.equal(work2.image, imageUrl);
    assert.equal(operations.some((op) => op.deleteOne), false);
  } finally {
    Attachment.find = originalFind;
    Attachment.bulkWrite = originalBulkWrite;
  }
});

test("بيانات مرفق البحث تستخدم عنوان البحث من title", async () => {
  const existing = savedEntry({ attachments: { journalFile: "/old.pdf" } });
  const application = makeApplication({ researches: [existing] });
  const originalFind = Attachment.find;

  Attachment.find = () => ({
    lean: async () => [
      {
        _id: "507f1f77bcf86cd799439031",
        applicationId,
        journalEntryId: existing._id,
        category: "journalFile",
        url: "/old.pdf",
        fileName: "old.pdf",
        originalName: "old.pdf",
        mimeType: "application/pdf",
      },
    ],
  });

  try {
    const res = await runUpdate(application, { status: "draft" });
    assert.equal(res.statusCode, 200, JSON.stringify(res.body));
    const attachment = res.body.data.attachments.find(
      (item) => item.kind === "research",
    );
    assert.ok(attachment, "مرفق البحث لازم يظهر في GET");
    assert.equal(attachment.researchTitle, existing.title);
  } finally {
    Attachment.find = originalFind;
  }
});
