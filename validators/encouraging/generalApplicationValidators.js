// تحقق Zod لـالجائزة التشجيعية: buildCreateGeneralApplicationSchema، buildUpdateGeneralApplicationSchema، createGeneralApplicationSchema، updateGeneralApplicationSchema، assignGeneralJudgersSchema، updateGeneralApplicationStatusSchema.
const { buildStatusAwareValidators } = require("./general/applicationValidators");

const buildForRole = (role) =>
  buildStatusAwareValidators({ role, maxListItems: null });

const buildCreateGeneralApplicationSchema = (role) =>
  buildForRole(role).createGeneralApplicationSchema;
const buildUpdateGeneralApplicationSchema = (role) =>
  buildForRole(role).updateGeneralApplicationSchema;

const applicantBase = buildForRole("applicant");

module.exports = {
  buildCreateGeneralApplicationSchema,
  buildUpdateGeneralApplicationSchema,
  createGeneralApplicationSchema: buildCreateGeneralApplicationSchema("applicant"),
  updateGeneralApplicationSchema: buildUpdateGeneralApplicationSchema("applicant"),
  assignGeneralJudgersSchema: applicantBase.assignGeneralJudgersSchema,
  updateGeneralApplicationStatusSchema: applicantBase.updateGeneralApplicationStatusSchema,
};
