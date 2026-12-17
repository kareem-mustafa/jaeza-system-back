const { buildStatusAwareValidators } = require("./human/applicationValidators");
const { STATUS } = require("../../utils/appreciation/human/status");
const { limits } = require("../../utils/appreciation/human/scoring");

// القسم (أ) في استمارة التقديرية الإنسانية: 7 أبحاث كحد أقصى إجمالًا
// (أبحاث المجلس + الأبحاث الدولية معًا)، وليس 7 لكل نوع.
const RESEARCH_MAX_PAPERS = limits.researchMaxPapers;
const RESEARCH_LIMIT_MESSAGE = `يُرجى ألا يزيد إجمالي أبحاث القسم (أ) عن ${RESEARCH_MAX_PAPERS} أبحاث.`;

const PROOF_PATH_BASE = "scientificActivity.academicActivities.bookTranslations";
const requireTranslationsOnSubmit = (uploadedProofPaths) => (data, ctx) => {
  if (data.status !== STATUS.PENDING) return;
  const list = data.scientificActivity?.academicActivities?.bookTranslations || [];
  list.forEach((entry, i) => {
    if (!entry?.title || !String(entry.title).trim()) {
      ctx.addIssue({
        code: "custom",
        message: "يُرجى إدخال عنوان الكتاب المترجم عند تقديم الطلب.",
        path: ["scientificActivity", "academicActivities", "bookTranslations", i, "title"],
      });
    }
    if (!entry?.file && !uploadedProofPaths?.has(`${PROOF_PATH_BASE}.${i}`)) {
      ctx.addIssue({
        code: "custom",
        message: "يُرجى إرفاق مستند إثبات الترجمة عند تقديم الطلب.",
        path: ["scientificActivity", "academicActivities", "bookTranslations", i, "file"],
      });
    }
  });
};

const enforceResearchLimit = (data, ctx) => {
  if (!data || typeof data !== "object") return;
  const total =
    (Array.isArray(data.councilApprovedResearch) ? data.councilApprovedResearch.length : 0) +
    (Array.isArray(data.internationalResearchEvaluation)
      ? data.internationalResearchEvaluation.length
      : 0);
  if (total > RESEARCH_MAX_PAPERS) {
    ctx.addIssue({
      code: "custom",
      path: ["councilApprovedResearch"],
      message: RESEARCH_LIMIT_MESSAGE,
    });
  }
};

const buildForRole = (role) =>
  buildStatusAwareValidators({
    role,
    maxListItems: null,
    maxEntries: RESEARCH_MAX_PAPERS,
  });

const withHumanRules = (schema, uploadedProofPaths) =>
  schema
    .superRefine(requireTranslationsOnSubmit(uploadedProofPaths))
    .superRefine(enforceResearchLimit);

const buildCreateHumanApplicationSchema = (role, uploadedProofPaths) =>
  withHumanRules(
    buildForRole(role).createHumanApplicationSchema,
    uploadedProofPaths,
  );
const buildUpdateHumanApplicationSchema = (role, uploadedProofPaths) =>
  withHumanRules(
    buildForRole(role).updateHumanApplicationSchema,
    uploadedProofPaths,
  );

const applicantBase = buildForRole("applicant");

module.exports = {
  buildCreateHumanApplicationSchema,
  buildUpdateHumanApplicationSchema,

  createHumanApplicationSchema: buildCreateHumanApplicationSchema("applicant"),
  updateHumanApplicationSchema: buildUpdateHumanApplicationSchema("applicant"),
  assignHumanJudgersSchema: applicantBase.assignHumanJudgersSchema,
  assignHumanJudgersSchemaFor: applicantBase.assignHumanJudgersSchemaFor,
  updateHumanApplicationStatusSchema: applicantBase.updateHumanApplicationStatusSchema,
  RESEARCH_MAX_PAPERS,
};
