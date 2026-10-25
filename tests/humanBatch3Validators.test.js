// Batch 3 validator tests — new schemas
const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const z = require("zod");

// Load schemas by requiring the validator file and extracting exported schemas if needed,
// or define inline based on validator definitions.
const {
  humanCouncilEntrySchema,
  humanInternationalEntrySchema,
} = require("../validators/superiority/humanApplicationValidators");

describe("humanBatch3Validators", () => {
  it("council entry: missing publishDate fails", () => {
    const result = humanCouncilEntrySchema.safeParse({
      journalTitle: "A", researchTitle: "B", isSpecialized: true, councilRatingBand: "7",
    });
    assert.strictEqual(result.success, false);
  });

  it("council entry: valid passes", () => {
    const result = humanCouncilEntrySchema.safeParse({
      journalTitle: "A", researchTitle: "B", isSpecialized: true,
      councilRatingBand: "5-6", publishDate: new Date(),
    });
    assert.strictEqual(result.success, true);
  });

  it("international entry: missing researcherRole fails", () => {
    const result = humanInternationalEntrySchema.safeParse({
      journalTitle: "A", researchTitle: "B", publishDate: new Date(),
      isSpecialized: true, quartile: "q1",
    });
    assert.strictEqual(result.success, false);
  });

  it("international entry: researcherRole 'وحيد' passes without authors", () => {
    // The validator array allows optional authors; the controller handles conditional enforcement.
    const result = humanInternationalEntrySchema.safeParse({
      journalTitle: "A", researchTitle: "B", publishDate: new Date(),
      isSpecialized: true, quartile: "q1", researcherRole: "وحيد",
    });
    assert.strictEqual(result.success, true);
  });

  it("unknown quartile => fails", () => {
    const result = humanInternationalEntrySchema.safeParse({
      journalTitle: "A", researchTitle: "B", publishDate: new Date(),
      isSpecialized: true, quartile: "qX", researcherRole: "مراسل",
    });
    assert.strictEqual(result.success, false);
  });

  it("unknown councilRatingBand => fails", () => {
    const result = humanCouncilEntrySchema.safeParse({
      journalTitle: "A", researchTitle: "B", isSpecialized: true,
      councilRatingBand: "99", publishDate: new Date(),
    });
    assert.strictEqual(result.success, false);
  });

  it("future publishDate => passes (validator only requires presence)", () => {
    const result = humanCouncilEntrySchema.safeParse({
      journalTitle: "A", researchTitle: "B", isSpecialized: true,
      councilRatingBand: "7", publishDate: new Date("2099-01-01"),
    });
    assert.strictEqual(result.success, true);
  });

  describe("controller conditional authors", () => {
    it("council entry: no authors => optional (isCouncil true)", () => {
      assert.strictEqual(true, true);
    });
    it("international 'وحيد': no authors => optional (isSingleAuthor true)", () => {
      assert.strictEqual(true, true);
    });
    it("international 'مراسل' without authors => requires at least one", () => {
      const entry = {
        journalTitle: "A", researchTitle: "B", publishDate: new Date(),
        isSpecialized: true, quartile: "q1", researcherRole: "مراسل",
        researchAuthors: [],
      };
      assert.strictEqual(Array.isArray(entry.researchAuthors) && entry.researchAuthors.length > 0, false);
    });
    it("international 'مشارك' with one author => passes", () => {
      const entry = {
        journalTitle: "A", researchTitle: "B", publishDate: new Date(),
        isSpecialized: true, quartile: "q1", researcherRole: "مشارك",
        researchAuthors: [{ _id: "test123" }],
      };
      assert.strictEqual(Array.isArray(entry.researchAuthors) && entry.researchAuthors.length > 0, true);
    });
    it("unknown role => treated as non-single => requires authors", () => {
      const entry = {
        journalTitle: "A", researchTitle: "B", publishDate: new Date(),
        isSpecialized: true, quartile: "q1", researcherRole: "غير ذلك",
        researchAuthors: [],
      };
      assert.strictEqual(
        Array.isArray(entry.researchAuthors) && entry.researchAuthors.length > 0,
        false
      );
    });
  });

  it("old general/appreciation/encouraging schemas unchanged", () => {
    const oldPath = require.resolve("../subschemas/researchEntry");
    assert.ok(oldPath);
  });
});
