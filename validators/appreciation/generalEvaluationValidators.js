// تحقق Zod لـالجائزة التقديرية: createAppreciationEvaluationSchema، updateAppreciationEvaluationSchema، updateAppreciationJudgmentStatusSchema، JUDGMENT_PENDING_STATUS، JUDGMENT_STATUSES.
const {
  createEvaluationSchema,
  updateEvaluationSchema,
  updateJudgmentStatusSchema,
  JUDGMENT_PENDING_STATUS,
  JUDGMENT_STATUSES,
} = require("./general/evaluationValidators");

module.exports = {
  createAppreciationEvaluationSchema: createEvaluationSchema,
  updateAppreciationEvaluationSchema: updateEvaluationSchema,
  updateAppreciationJudgmentStatusSchema: updateJudgmentStatusSchema,
  JUDGMENT_PENDING_STATUS,
  JUDGMENT_STATUSES,
};
