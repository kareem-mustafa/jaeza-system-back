const test = require("node:test");
const assert = require("node:assert/strict");

const { buildCreateGeneralApplicationSchema } = require("../../validators/superiority/generalApplicationValidators");
const { COMMUNITY_ACTIVITY_TITLES, ADMINISTRATIVE_POSITIONS } = require("../../utils/superiority/general/references");
const { COMMUNITY_ACTIVITY_TITLES: SHARED_TITLES } = require("../../utils/communityActivities");

const AWARD_ID = "66a1b2c3d4e5f60718293a4b";
const schema = buildCreateGeneralApplicationSchema("applicant");

const payloadWith = (scientificActivity) => ({
  awardId: AWARD_ID,
  status: "draft",
  scientificActivity,
});

test("قائمة التفوق-عام المعيارية مطابقة لما تعرضه الواجهة (formRules) ولاستمارات الصور", () => {
  assert.deepEqual(COMMUNITY_ACTIVITY_TITLES, SHARED_TITLES);
});

test("كل الأنشطة المعيارية تُقبل عند الإرسال", () => {
  for (const title of COMMUNITY_ACTIVITY_TITLES) {
    const result = schema.safeParse(
      payloadWith({ communityActivities: [{ title: [title], count: 1, file: "/u/a.pdf" }] }),
    );
    assert.equal(result.success, true, `يجب قبول النشاط: ${title}`);
  }
});

test("كل المناصب الإدارية تُقبل في قسم المناصب المستقل", () => {
  for (const title of ADMINISTRATIVE_POSITIONS) {
    const result = schema.safeParse(
      payloadWith({ administrativePositions: [{ title: [title], file: "/u/p.pdf" }] }),
    );
    assert.equal(result.success, true, `يجب قبول المنصب: ${title}`);
  }
});

test("الأسماء القديمة تتحول للمعياري عند الحفظ", () => {
  const result = schema.safeParse(
    payloadWith({
      communityActivities: [
        { title: ["المشروعات القومية"], count: 1, file: "/u/a.pdf" },
        { title: ["مشاركة في أعمال إنشائية"], count: 1, file: "/u/b.pdf" },
        { title: ["المشاركة في الأعمال الإنشائية"], count: 1, file: "/u/c.pdf" },
        { title: ["استشارات وخدمات مجتمعية"], count: 1, file: "/u/d.pdf" },
      ],
    }),
  );
  assert.equal(result.success, true);
  const titles = result.data.scientificActivity.communityActivities.map((r) => r.title[0]);
  assert.deepEqual(titles, [
    "المشاريع القومية",
    "المشاركة في الأعمال الإنشائية",
    "المشاركة في الأعمال الإنشائية",
    "استشارات وخدمات مجتمعية وثقافية",
  ]);
});

test("صف «مناصب إدارية» القديم داخل الأنشطة يترحل للمناصب بنفس الملف", () => {
  const result = schema.safeParse(
    payloadWith({
      communityActivities: [
        { title: ["مناصب إدارية"], count: 1, administrativePosition: "رئيس قسم", file: "/u/pos.pdf" },
      ],
      administrativePositions: [{ title: ["عميد كلية"], file: "/u/dean.pdf" }],
    }),
  );
  assert.equal(result.success, true);
  assert.deepEqual(result.data.scientificActivity.communityActivities, []);
  const positions = result.data.scientificActivity.administrativePositions;
  assert.equal(positions.length, 2);
  assert.deepEqual(positions[1].title, ["رئيس قسم"]);
  assert.equal(positions[1].file, "/u/pos.pdf");
});
