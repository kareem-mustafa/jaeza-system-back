const { buildStatusAwareValidators } = require("./human/applicationValidators");
const { STATUS } = require("../../utils/superiority/human/status");
const {
  limits: SUPERIORITY_HUMAN_LIMITS,
} = require("../../utils/superiority/human/scoring");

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

const buildForRole = (role) =>
  buildStatusAwareValidators({
    role,
    maxListItems: null,
    councilMaxEntries: SUPERIORITY_HUMAN_LIMITS.councilMaxResearches,
    internationalMaxEntries: SUPERIORITY_HUMAN_LIMITS.internationalMaxResearches,
  });

const buildCreateHumanApplicationSchema = (role, uploadedProofPaths) =>
  buildForRole(role).createHumanApplicationSchema.superRefine(
    requireTranslationsOnSubmit(uploadedProofPaths),
  );
const buildUpdateHumanApplicationSchema = (role, uploadedProofPaths) =>
  buildForRole(role).updateHumanApplicationSchema.superRefine(
    requireTranslationsOnSubmit(uploadedProofPaths),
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
};
