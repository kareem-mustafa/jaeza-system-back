const test = require("node:test");
const assert = require("node:assert/strict");

const { buildCreateAppreciationApplicationSchema } = require("../../validators/appreciation/generalApplicationValidators");
const { COMMUNITY_ACTIVITY_TITLES } = require("../../utils/appreciation/general/references");
const { COMMUNITY_ACTIVITY_TITLES: SHARED_TITLES } = require("../../utils/communityActivities");

const AWARD_ID = "66a1b2c3d4e5f60718293a4b";
const schema = buildCreateAppreciationApplicationSchema("applicant");

const payloadWith = (communityActivities) => ({
  awardId: AWARD_ID,
  status: "draft",
  scientificActivity: {
    fundedResearch: {
      isMain: { active: true, count: 1, file: "/u/main.pdf" },
      isParticipant: { active: true, count: 1, file: "/u/part.pdf" },
      isUni: { active: true, count: 1, file: "/u/uni.pdf" },
      isCenterOrLab: { active: true, count: 1, file: "/u/lab.pdf" },
    },
    communityActivities,
    administrativePositions: [{ title: ["عميد كلية"], file: "/u/dean.pdf" }],
  },
});

test("قائمة التقديرية-عام المعيارية مطابقة لما تعرضه الواجهة (formRules)", () => {
  assert.deepEqual(COMMUNITY_ACTIVITY_TITLES, SHARED_TITLES);
});

test("المشروعات البحثية الممولة (بند ٧) تُقبل بملفاتها كما يرسلها الفرونت", () => {
  const result = schema.safeParse(payloadWith([{ title: ["القوافل"], count: 1, file: "/u/c.pdf" }]));
  assert.equal(result.success, true);
  const fr = result.data.scientificActivity.fundedResearch;
  assert.equal(fr.isMain.file, "/u/main.pdf");
  assert.equal(fr.isUni.file, "/u/uni.pdf");
  assert.equal(fr.isCenterOrLab.file, "/u/lab.pdf");
});

test("الاسم المعياري «المشاريع القومية» يُقبل (كان مرفوضًا من enum الباك)", () => {
  const result = schema.safeParse(payloadWith([{ title: ["المشاريع القومية"], count: 1, file: "/u/c.pdf" }]));
  assert.equal(result.success, true);
  assert.deepEqual(result.data.scientificActivity.communityActivities[0].title, ["المشاريع القومية"]);
});

test("الأسماء القديمة تتحول للمعياري عند الحفظ", () => {
  const result = schema.safeParse(
    payloadWith([
      { title: ["المشروعات القومية"], count: 1, file: "/u/a.pdf" },
      { title: ["مشاركة في أعمال إنشائية"], count: 1, file: "/u/b.pdf" },
    ]),
  );
  assert.equal(result.success, true);
  const titles = result.data.scientificActivity.communityActivities.map((r) => r.title[0]);
  assert.deepEqual(titles, ["المشاريع القومية", "المشاركة في الأعمال الإنشائية"]);
});

test("صف «مناصب إدارية» القديم داخل الأنشطة يترحل للمناصب بنفس الملف", () => {
  const result = schema.safeParse(
    payloadWith([
      { title: ["مناصب إدارية"], count: 1, administrativePosition: "رئيس قسم", file: "/u/pos.pdf" },
    ]),
  );
  assert.equal(result.success, true);
  assert.deepEqual(result.data.scientificActivity.communityActivities, []);
  const positions = result.data.scientificActivity.administrativePositions;
  assert.equal(positions.length, 2);
  assert.deepEqual(positions[1].title, ["رئيس قسم"]);
  assert.equal(positions[1].file, "/u/pos.pdf");
});
