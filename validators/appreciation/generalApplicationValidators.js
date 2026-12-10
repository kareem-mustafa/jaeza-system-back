// تحقق Zod لـالجائزة التقديرية: buildCreateAppreciationApplicationSchema، buildUpdateAppreciationApplicationSchema، createAppreciationApplicationSchema، updateAppreciationApplicationSchema، assignAppreciationJudgersSchema، updateAppreciationApplicationStatusSchema.
const { buildStatusAwareValidators } = require("./general/applicationValidators");
const { STATUS } = require("../../utils/appreciation/general/status");

 
const requirePublishingProofOnSubmit = (uploadedProofPaths) => (data, ctx) => {
  if (data.status !== STATUS.PENDING) return;
  const publishing = data.internationalPublishing || {};
  const hasProof =
    publishing.file || uploadedProofPaths?.has("internationalPublishing");
  if (!hasProof) {
    ctx.addIssue({
      code: "custom",
      message: "يُرجى إرفاق مستند إثبات النشر العلمي عند تقديم الطلب.",
      path: ["internationalPublishing", "file"],
    });
  }
};

const buildForRole = (role) => buildStatusAwareValidators({ role });



const withSubmitRules = (schemaFactory, uploadedProofPaths) =>
  schemaFactory.superRefine((data, ctx) => {
    requirePublishingProofOnSubmit(uploadedProofPaths)(data, ctx);
  });

const buildCreateAppreciationApplicationSchema = (role, uploadedProofPaths) =>
  withSubmitRules(buildForRole(role).createGeneralApplicationSchema, uploadedProofPaths);
const buildUpdateAppreciationApplicationSchema = (role, uploadedProofPaths) =>
  withSubmitRules(buildForRole(role).updateGeneralApplicationSchema, uploadedProofPaths);

const applicantBase = buildForRole("applicant");

module.exports = {
  buildCreateAppreciationApplicationSchema,
  buildUpdateAppreciationApplicationSchema,
  
  createAppreciationApplicationSchema: buildCreateAppreciationApplicationSchema("applicant"),
  updateAppreciationApplicationSchema: buildUpdateAppreciationApplicationSchema("applicant"),
  assignAppreciationJudgersSchema: applicantBase.assignGeneralJudgersSchema,
  updateAppreciationApplicationStatusSchema: applicantBase.updateGeneralApplicationStatusSchema,
};
