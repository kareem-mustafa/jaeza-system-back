process.env.JWT_SECRET ||= "test-secret";
process.env.PDF_PREWARM = "0";

// اختبار المسودة والاستدعاء للتعديل — جائزة التقديرية (العلوم الإنسانية):
// الحفظ كمسودة يحفظ كل الحقول بدون استثناء (لا validation عند المسودة)،
// والاستدعاء يرجّع الأبحاث (بدور المتقدم) والأنشطة والمرفقات والـcount بنفس الشكل.
const assert = require("node:assert/strict");
const { test } = require("node:test");
const mongoose = require("mongoose");

const validators = require("../../validators/appreciation/humanApplicationValidators");
const Application = require("../../models/appreciation/human/application");

const awardId = "507f1f77bcf86cd799439011";
const applicantId = "507f191e810c19729de860ea";

const draftPayload = {
  awardId,
  status: "draft",
  internationalResearchEvaluation: [
    {
      researchTitle: "بحث دولي ناقص البيانات",
      researcherRole: "مراسل",
      publishDate: "2019-03-05",
      attachments: { proof: "/files/appreciation/human/research-1.pdf" },
    },
  ],
  councilApprovedResearch: [
    {
      researchTitle: "بحث مجلس ناقص",
      councilRatingBand: "7",
      attachments: { proof: "/files/appreciation/human/council-1.pdf" },
    },
  ],
  scientificActivity: {
    communityActivities: [
      { title: ["المشروعات القومية"], count: 3, pdf: "/files/appreciation/human/activity-1.pdf" },
      {
        title: ["مناصب إدارية"],
        administrativePosition: "رئيس قسم",
        pdf: "/files/appreciation/human/position-1.pdf",
        image: "/files/appreciation/human/position-1.png",
      },
    ],
  },
  internationalPublishing: { hIndex: 7, citations: 40 },
};

test("appreciation-human draft save accepts an incomplete application without validation", async () => {
  const parsed = validators.createHumanApplicationSchema.safeParse(draftPayload);
  assert.equal(parsed.success, true, JSON.stringify(parsed.error?.issues));

  const doc = new Application({
    ...parsed.data,
    applicantId,
    status: "draft",
  });
  // السيرفر يضيف مرفقات الأبحاث من الملفات المرفوعة (وليس من الـJSON)
  doc.internationalResearchEvaluation[0].attachments = { proof: "/files/appreciation/human/research-1.pdf" };
  doc.councilApprovedResearch[0].attachments = { proof: "/files/appreciation/human/council-1.pdf" };

  // المسودة: كل الحقول اختيارية — لا يوجد أي خطأ إلزام
  await doc.validate();
  assert.equal(doc.status, "draft");
});

test("appreciation-human recall returns every saved field as the frontend sent it", async () => {
  const parsed = validators.createHumanApplicationSchema.safeParse(draftPayload);
  assert.equal(parsed.success, true);

  const doc = new Application({ ...parsed.data, applicantId, status: "draft" });
  doc.internationalResearchEvaluation[0].attachments = { proof: "/files/appreciation/human/research-1.pdf" };
  doc.councilApprovedResearch[0].attachments = { proof: "/files/appreciation/human/council-1.pdf" };
  await doc.validate();
  const recalled = doc.toObject({ flattenMaps: true });

  // الأبحاث: الحقول + دور المتقدم + المرفقات
  const intl = recalled.internationalResearchEvaluation[0];
  assert.equal(intl.researchTitle, "بحث دولي ناقص البيانات");
  assert.equal(intl.researcherRole, "مراسل");
  assert.equal(intl.attachments.proof, "/files/appreciation/human/research-1.pdf");

  const council = recalled.councilApprovedResearch[0];
  assert.equal(council.researchTitle, "بحث مجلس ناقص");
  assert.equal(council.councilRatingBand, "7");
  assert.equal(council.attachments.proof, "/files/appreciation/human/council-1.pdf");

  // الأنشطة: بروف كل نشاط والـcount
  const activities = recalled.scientificActivity.communityActivities;
  assert.equal(activities.length, 2);
  assert.equal(activities[0].count, 3);
  assert.equal(activities[0].pdf, "/files/appreciation/human/activity-1.pdf");
  assert.equal(activities[1].administrativePosition, "رئيس قسم");
  assert.equal(activities[1].pdf, "/files/appreciation/human/position-1.pdf");
  assert.equal(activities[1].image, "/files/appreciation/human/position-1.png");

  // النشر الدولي
  assert.equal(recalled.internationalPublishing.hIndex, 7);
  assert.equal(recalled.internationalPublishing.citations, 40);

  // المؤلفون محذوفون نهائيًا من أي شكل يُرجَّع للفرونت
  assert.equal("researchAuthors" in intl, false);
  assert.equal("researchAuthors" in council, false);
  assert.equal(String(recalled.applicantId), applicantId);
  assert.equal(String(recalled.awardId), awardId);
});

test("appreciation-human submit of the same incomplete draft is refused by validation", () => {
  const submitted = validators.createHumanApplicationSchema.safeParse({
    ...draftPayload,
    status: "pending",
  });
  assert.equal(submitted.success, false, "incomplete entries must fail on submit");
});
