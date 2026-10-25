// Batch 2 V2 scoring tests — new file, existing tests must remain unaffected.
const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  filterResearchEntriesWithinFiveYears,
  calculateCouncilResearchScoreV2,
  calculateInternationalResearchScoreV2,
  capBlock6V2,
  aggregateSectionB,
  calculateCombinedGroupScoreV2,
  calculateStudentCommunityActivitiesScoreV2,
  calculateBodyMembershipScoreV2,
} = require("../utils/superiority/human/humanCScoring");
const { HUMAN_LIMITS_V2 } = require("../utils/superiority/human/evaluationLimits");

describe("humanScoringV2", () => {
  const now = new Date("2026-01-01T00:00:00Z");

  describe("filterResearchEntriesWithinFiveYears", () => {
    it("returns [] for null", () => {
      assert.deepStrictEqual(filterResearchEntriesWithinFiveYears(null, now), []);
    });
    it("excludes entries older than 5 years", () => {
      const entries = [
        { publishDate: new Date("2020-01-01").toISOString() },
        { publishDate: new Date("2025-01-01").toISOString() },
      ];
      assert.strictEqual(filterResearchEntriesWithinFiveYears(entries, now).length, 1);
    });
  });

  describe("calculateCouncilResearchScoreV2", () => {
    const makeEntry = (band, specialized) => ({
      councilRatingBand: band,
      isSpecialized: specialized === true,
      publishDate: new Date("2024-06-01").toISOString(),
    });

    it("8 band x specialized cases = 8 values, sum capped at 20", () => {
      const cases = [
        ["7", true, 5], ["7", false, 4],
        ["5-6", true, 4], ["5-6", false, 3],
        ["3-4", true, 3], ["3-4", false, 2],
        ["1-2", true, 2], ["1-2", false, 1],
      ];
      for (const [band, spec, expected] of cases) {
        assert.strictEqual(
          calculateCouncilResearchScoreV2([makeEntry(band, spec === true ? true : false)], now),
          expected,
          `band=${band} spec=${spec}`
        );
      }
    });
    it("caps at 20", () => {
      const many = Array(6).fill({ councilRatingBand: "7", isSpecialized: true, publishDate: new Date("2024-01-01").toISOString() });
      assert.strictEqual(calculateCouncilResearchScoreV2(many, now), 20);
    });
    it("old entry excluded => 0 contribution", () => {
      assert.strictEqual(
        calculateCouncilResearchScoreV2([{ councilRatingBand: "7", isSpecialized: true, publishDate: "2018-01-01" }], now),
        0
      );
    });
    it("missing publishDate => excluded", () => {
      assert.strictEqual(
        calculateCouncilResearchScoreV2([{ councilRatingBand: "7", isSpecialized: true }], now),
        0
      );
    });
    it("unknown band => 0", () => {
      assert.strictEqual(
        calculateCouncilResearchScoreV2([{ councilRatingBand: "99", isSpecialized: true, publishDate: new Date("2024-01-01").toISOString() }], now),
        0
      );
    });
    it("null => 0", () => assert.strictEqual(calculateCouncilResearchScoreV2(null, now), 0));
  });

  describe("calculateInternationalResearchScoreV2", () => {
    const makeEntry = (q, role, spec) => ({
      quartile: q,
      researcherRole: role,
      isSpecialized: spec === true,
      publishDate: new Date("2024-06-01").toISOString(),
    });

    it("24 cases (4 quarters x 3 roles x 2 specialization) matched by fixed table", () => {
      const expected = {
        q1: { "وحيد": { true: 7, false: 6 }, "مراسل": { true: 6, false: 5 }, "مشارك": { true: 5, false: 4 } },
        q2: { "وحيد": { true: 6, false: 5 }, "مراسل": { true: 5, false: 4 }, "مشارك": { true: 4, false: 3 } },
        q3: { "وحيد": { true: 5, false: 4 }, "مراسل": { true: 4, false: 3 }, "مشارك": { true: 3, false: 2 } },
        q4: { "وحيد": { true: 4, false: 3 }, "مراسل": { true: 3, false: 2 }, "مشارك": { true: 2, false: 1 } },
      };
      for (const [q, roles] of Object.entries(expected)) {
        for (const [role, vals] of Object.entries(roles)) {
          assert.strictEqual(
            calculateInternationalResearchScoreV2([makeEntry(q, role, true)], now),
            vals.true,
            `q=${q} role=${role} spec=true`
          );
          assert.strictEqual(
            calculateInternationalResearchScoreV2([makeEntry(q, role, false)], now),
            vals.false,
            `q=${q} role=${role} spec=false`
          );
        }
      }
    });
    it("caps at 35", () => {
      const many = Array(10).fill(makeEntry("q1", "وحيد", true));
      assert.strictEqual(calculateInternationalResearchScoreV2(many, now), 35);
    });
    it("old entry excluded => 0", () => {
      assert.strictEqual(
        calculateInternationalResearchScoreV2([{ quartile: "q1", researcherRole: "وحيد", isSpecialized: true, publishDate: "2018-01-01" }], now),
        0
      );
    });
    it("unknown quartile or role => 0 contribution", () => {
      assert.strictEqual(
        calculateInternationalResearchScoreV2([{ quartile: "qX", researcherRole: "وحيد", isSpecialized: true, publishDate: new Date("2024-01-01").toISOString() }], now),
        0
      );
      assert.strictEqual(
        calculateInternationalResearchScoreV2([{ quartile: "q1", researcherRole: "غير ذلك", isSpecialized: true, publishDate: new Date("2024-01-01").toISOString() }], now),
        0
      );
    });
    it("null => 0", () => assert.strictEqual(calculateInternationalResearchScoreV2(null, now), 0));
  });

  describe("capBlock6V2", () => {
    it("caps raw at 10", () => {
      assert.strictEqual(capBlock6V2(12), 10);
      assert.strictEqual(capBlock6V2(10), 10);
    });
    it("non-number => 0", () => assert.strictEqual(capBlock6V2("x"), 0));
  });

  describe("aggregateSectionB", () => {
    it("items 1-5 capped at 7 each + block6 capped at 10 => total capped at 45", () => {
      // 5 items * 7 = 35 + block6 10 = 45 => exactly cap
      const scores = {
        awards: 7, body: 7, conf: 7, thesis: 7, combined: 7, promotion: 0, block6: 10, university: 0
      };
      assert.strictEqual(aggregateSectionB(scores, HUMAN_LIMITS_V2), 45);
    });
    it("excess above 45 capped at 45", () => {
      const scores = { awards: 7, body: 7, conf: 7, thesis: 7, combined: 5, promotion: 0, block6: 20, university: 5 };
      assert.strictEqual(aggregateSectionB(scores, HUMAN_LIMITS_V2), 45);
    });
  });

  describe("final total V2", () => {
    it("A (20+35) + B (45) => 100", () => {
      // This is a conceptual test; aggregateSectionB doesn't include A.
      const a = 55; // 20 + 35
      const b = aggregateSectionB({ awards: 7, body: 7, conf: 7, thesis: 7, combined: 7, promotion: 0, block6: 10, university: 0 }, HUMAN_LIMITS_V2);
      assert.strictEqual(a + b, 100);
    });
  });

  describe("V2 weight changes", () => {
    it("student community activities = 2 per item, cap 2", () => {
      const acts = [{ title: ["أنشطة طلابية ومجتمعية"], count: 3 }];
      assert.strictEqual(calculateStudentCommunityActivitiesScoreV2(acts, HUMAN_LIMITS_V2), 2);
    });
    it("book chapter weight in V2 = 1 (was 0.5)", () => {
      const sa = { publishedWorks: [{ scope: "chapter" }], reviewActivities: {}, academicActivities: { bookTranslation: { count: 0 } }, fundedResearch: {} };
      // chapter weight now 1 => publicationsScore = 1
      assert.strictEqual(calculateCombinedGroupScoreV2(sa, HUMAN_LIMITS_V2), 1);
    });
    it("funded university project = 0.5", () => {
      const sa = { publishedWorks: [], reviewActivities: {}, academicActivities: { bookTranslation: { count: 0 } }, fundedResearch: { isUni: { count: 1 } } };
      assert.strictEqual(calculateCombinedGroupScoreV2(sa, HUMAN_LIMITS_V2), 0.5);
    });
  });

  describe("calculateBodyMembershipScoreV2", () => {
    it("isInternational = 1, isSpecial = 0.5, isLocal = 0.5", () => {
      const body = { isInternational: { count: 1 }, isSpecial: { count: 1 }, isLocal: { count: 1 } };
      assert.strictEqual(calculateBodyMembershipScoreV2(body), 2);
    });
    it("3 elements isSpecial = 1.5", () => {
      const body = { isSpecial: { count: 3 } };
      assert.strictEqual(calculateBodyMembershipScoreV2(body), 1.5);
    });
    it("cap at 7 (20 isInternational = 20 raw => capped at 7)", () => {
      const body = { isInternational: { count: 20 } };
      assert.strictEqual(calculateBodyMembershipScoreV2(body), 7);
    });
    it("null => 0", () => assert.strictEqual(calculateBodyMembershipScoreV2(null), 0));
    it("old calculateBodyMembershipScore unchanged (isSpecial = 1)", () => {
      const { calculateBodyMembershipScore } = require("../utils/superiority/human/humanCScoring");
      const body = { isSpecial: { count: 2 } };
      assert.strictEqual(calculateBodyMembershipScore(body), 2);
    });
  });
});
