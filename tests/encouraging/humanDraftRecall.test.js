process.env.JWT_SECRET ||= "test-secret";
process.env.PDF_PREWARM = "0";

// اختبار المسودة والاستدعاء للتعديل — جائزة التقديرية (العلوم الإنسانية):
// الحفظ كمسودة يحفظ كل الحقول بدون استثناء (لا validation عند المسودة)،
// والاستدعاء يرجّع الأبحاث (بدور المتقدم) والأنشطة والمرفقات والـcount بنفس الشكل.
const assert = require("node:assert/strict");
const { test } = require("node:test");
const mongoose = require("mongoose");

const validators = require("../../validators/encouraging/humanApplicationValidators");
const Application = require("../../models/encouraging/human/application");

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
      attachments: { proof: "/files/encouraging/human/research-1.file" },
    },
  ],
  councilApprovedResearch: [
    {
      researchTitle: "بحث مجلس ناقص",
      councilRatingBand: "7",
      attachments: { proof: "/files/encouraging/human/council-1.file" },
    },
  ],
  scientificInternationalResearch: [
    {
      researchTitle: "بحث علمي دولي ناقص",
      classification: "council",
      councilRatingBand: "1-3",
      researcherRole: "وحيد",
    },
  ],
  scientificActivity: {
    communityActivities: [
      { title: ["المشروعات القومية"], count: 3, file: "/files/encouraging/human/activity-1.file" },
    ],
    administrativePositions: [
      {
        title: ["رئيس قسم"],
        file: "/files/encouraging/human/position-1.file",
      },
    ],
  },
};

test("encouraging-human draft save accepts an incomplete application without validation", async () => {
  const parsed = validators.createHumanApplicationSchema.safeParse(draftPayload);
  assert.equal(parsed.success, true, JSON.stringify(parsed.error?.issues));

  const doc = new Application({
    ...parsed.data,
    applicantId,
    status: "draft",
  });
  // السيرفر يضيف مرفقات الأبحاث من الملفات المرفوعة (وليس من الـJSON)
  doc.internationalResearchEvaluation[0].attachments = { proof: "/files/encouraging/human/research-1.file" };
  doc.councilApprovedResearch[0].attachments = { proof: "/files/encouraging/human/council-1.file" };

  // المسودة: كل الحقول اختيارية — لا يوجد أي خطأ إلزام
  await doc.validate();
  assert.equal(doc.status, "draft");
});

test("encouraging-human recall returns every saved field as the frontend sent it", async () => {
  const parsed = validators.createHumanApplicationSchema.safeParse(draftPayload);
  assert.equal(parsed.success, true);

  const doc = new Application({ ...parsed.data, applicantId, status: "draft" });
  doc.internationalResearchEvaluation[0].attachments = { proof: "/files/encouraging/human/research-1.file" };
  doc.councilApprovedResearch[0].attachments = { proof: "/files/encouraging/human/council-1.file" };
  await doc.validate();
  const recalled = doc.toObject({ flattenMaps: true });

  // الأبحاث: الحقول + دور المتقدم + المرفقات
  const intl = recalled.internationalResearchEvaluation[0];
  assert.equal(intl.researchTitle, "بحث دولي ناقص البيانات");
  assert.equal(intl.researcherRole, "مراسل");
  assert.equal(intl.attachments.proof, "/files/encouraging/human/research-1.file");

  const council = recalled.councilApprovedResearch[0];
  assert.equal(council.researchTitle, "بحث مجلس ناقص");
  assert.equal(council.councilRatingBand, "7");
  assert.equal(council.attachments.proof, "/files/encouraging/human/council-1.file");

  // الأنشطة: بروف كل نشاط والـcount
  const activities = recalled.scientificActivity.communityActivities;
  assert.equal(activities.length, 1);
  assert.equal(activities[0].count, 3);
  assert.equal(activities[0].file, "/files/encouraging/human/activity-1.file");
  const positions = recalled.scientificActivity.administrativePositions;
  assert.equal(positions.length, 1);
  assert.deepEqual(positions[0].title, ["رئيس قسم"]);
  assert.equal(positions[0].file, "/files/encouraging/human/position-1.file");

  // التقييم العلمي للبحوث الدولية
  const scientific = recalled.scientificInternationalResearch[0];
  assert.equal(scientific.researchTitle, "بحث علمي دولي ناقص");
  assert.equal(scientific.classification, "council");
  assert.equal(scientific.councilRatingBand, "1-3");
  assert.equal(scientific.researcherRole, "وحيد");

  // المؤلفون محذوفون نهائيًا من أي شكل يُرجَّع للفرونت
  assert.equal("researchAuthors" in intl, false);
  assert.equal("researchAuthors" in council, false);
  assert.equal(String(recalled.applicantId), applicantId);
  assert.equal(String(recalled.awardId), awardId);
});

test("encouraging-human submit of the same incomplete draft is refused by validation", () => {
  const submitted = validators.createHumanApplicationSchema.safeParse({
    ...draftPayload,
    status: "pending",
  });
  assert.equal(submitted.success, false, "incomplete entries must fail on submit");
});
