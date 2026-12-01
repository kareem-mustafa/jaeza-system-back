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
