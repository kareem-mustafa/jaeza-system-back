const test = require("node:test");
const assert = require("node:assert/strict");

const {
  collectItemFileRefs,
  mergeItemFiles,
  academicMirrorPath,
  mirrorAcademicActivityFiles,
} = require("../../utils/appreciation/general/files");

const IMG = "/uploads/appreciation/general/proof.png";

test("تجميع مراجع الملفات من أعلام itemFlag المتداخلة", () => {
  const sa = {
    awardsGrantsPatents: {
      isGlobal: { active: true, award: { active: true, file: IMG } },
      isRegional: { award: { active: false } },
    },
    scientificBodyMembership: {
      isInternational: { active: true, file: "/body.png" },
    },
    conferenceParticipation: {
      isOrganizing: { active: true, count: 2, file: "/conf.png" },
    },
    thesisSupervision: { isSupervised: { active: true, file: "/thesis.png" } },
    academicActivities: {
      reviewActivities: { isBook: { active: true, file: "/review.png" } },
    },
  };

  const refs = collectItemFileRefs(sa, null);
  const byCategory = refs.map((ref) => `${ref.itemType}:${ref.category}:${ref.url}`);

  assert.deepEqual(byCategory.sort(), [
    "award:file:/uploads/appreciation/general/proof.png",
    "isBook:file:/review.png",
    "isInternational:file:/body.png",
    "isOrganizing:file:/conf.png",
    "isSupervised:file:/thesis.png",
  ]);
});

test("دمج ملفات itemFlag القديمة عند غياب ملف جديد", () => {
  const oldRoot = {
    fundedResearch: { isMain: { _id: "64b64c000000000000000001", file: "/old.png" } },
  };
  const newRoot = {
    fundedResearch: { isMain: { _id: "64b64c000000000000000001", active: true } },
  };

  mergeItemFiles(oldRoot, newRoot);

  assert.equal(newRoot.fundedResearch.isMain.file, "/old.png");
});

test("مسارات مرآة academicActivities <-> البنود العلوية", () => {
  assert.equal(
    academicMirrorPath("scientificActivity.thesisSupervision.isSupervised"),
    "scientificActivity.academicActivities.thesisSupervision.isSupervised",
  );
  assert.equal(
    academicMirrorPath("scientificActivity.academicActivities.reviewActivities.isBook"),
    "scientificActivity.reviewActivities.isBook",
  );
  assert.equal(
    academicMirrorPath("scientificActivity[publishedWorks][2]"),
    "scientificActivity.academicActivities.publishedWorks.2",
  );
  assert.equal(academicMirrorPath("scientificActivity.fundedResearch.isMain"), null);
  assert.equal(academicMirrorPath("internationalPublishing"), null);
});

test("مرآة ملفات academicActivities: ملف العلوية يتحفظ في النسختين والعكس", () => {
  const sa = {
    thesisSupervision: { isSupervised: { active: true, count: 3, file: "/thesis.png" } },
    academicActivities: {
      thesisSupervision: { isSupervised: { active: true, count: 3 } },
      reviewActivities: { isThesis: { active: true, file: "/review-aa.png" } },
      publishedWorks: [{ scope: "local" }],
    },
    reviewActivities: { isThesis: { active: true, count: 1 } },
    publishedWorks: [{ scope: "local", file: "/work.png" }],
  };

  mirrorAcademicActivityFiles(sa);

  assert.equal(sa.academicActivities.thesisSupervision.isSupervised.file, "/thesis.png");
  assert.equal(sa.reviewActivities.isThesis.file, "/review-aa.png");
  assert.equal(sa.academicActivities.publishedWorks[0].file, "/work.png");
});

test("مرآة academicActivities بلا بنود أصلًا: تُنشئ العنصر المقابل بالملف فقط", () => {
  const sa = {
    publishedWorks: [{ scope: "international", file: "/only-top.png" }],
  };

  mirrorAcademicActivityFiles(sa);

  assert.equal(sa.academicActivities.publishedWorks[0].file, "/only-top.png");
});
