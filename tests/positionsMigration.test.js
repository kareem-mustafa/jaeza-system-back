process.env.JWT_SECRET ||= "test-secret";

// هجرة المناصب الإدارية: النقل من النشاط المجتمعي + التكرار الآمن.
const { test } = require("node:test");
const assert = require("node:assert/strict");

const { planDocument } = require("../scripts/migrateAdministrativePositions");

const legacyDoc = () => ({
  _id: "a1",
  scientificActivity: {
    communityActivities: [
      { title: ["المشروعات القومية"], count: 2, file: "/uploads/act.pdf" },
      {
        title: ["مناصب إدارية"],
        administrativePosition: "رئيس قسم",
        file: "/uploads/pos.pdf",
      },
      { title: ["مناصب إدارية"] },
    ],
  },
});

test("migration moves the position and keeps the other activity", () => {
  const plan = planDocument(legacyDoc());
  assert.ok(plan, "the document must change");
  assert.equal(plan.communityActivities.length, 1);
  assert.deepEqual(plan.communityActivities[0].title, ["المشروعات القومية"]);
  assert.equal(plan.administrativePositions.length, 1);
  assert.deepEqual(plan.administrativePositions[0].title, ["رئيس قسم"]);
  assert.equal(plan.administrativePositions[0].file, "/uploads/pos.pdf");
  assert.deepEqual(plan.files, ["/uploads/pos.pdf"]);
});

test("migration is a no-op after it ran", () => {
  const plan = planDocument(legacyDoc());
  const migrated = {
    _id: "a1",
    scientificActivity: {
      communityActivities: plan.communityActivities,
      administrativePositions: plan.administrativePositions,
    },
  };
  assert.equal(planDocument(migrated), null, "second run must change nothing");
});

test("migration keeps positions that are already in place", () => {
  const plan = planDocument({
    scientificActivity: {
      communityActivities: [
        { title: ["مناصب إدارية"], administrativePosition: "عميد كلية", file: "/uploads/b.pdf" },
      ],
      administrativePositions: [{ title: ["رئيس جامعة"], file: "/uploads/a.pdf" }],
    },
  });
  assert.deepEqual(
    plan.administrativePositions.map((entry) => entry.title[0]),
    ["رئيس جامعة", "عميد كلية"],
  );
});

test("migration normalizes the old pdf field on a position", () => {
  const plan = planDocument({
    scientificActivity: {
      communityActivities: [],
      administrativePositions: [{ title: ["وكيل كلية"], pdf: "/uploads/c.pdf" }],
    },
  });
  assert.ok(plan);
  assert.equal(plan.administrativePositions[0].file, "/uploads/c.pdf");
  assert.equal("pdf" in plan.administrativePositions[0], false);
});

test("migration leaves a document with no positions untouched", () => {
  assert.equal(
    planDocument({
      scientificActivity: {
        communityActivities: [{ title: ["القوافل"], count: 1 }],
      },
    }),
    null,
  );
});
