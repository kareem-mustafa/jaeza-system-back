// تحقق Zod لـجائزة التفوق: JUDGMENT_PENDING_STATUS، JUDGMENT_STATUSES.
const {
  buildEvaluationValidators,
  JUDGMENT_PENDING_STATUS,
  JUDGMENT_STATUSES,
} = require("./general/evaluationValidators");
const config = require("../../utils/superiority/general/scoring");

const validators = buildEvaluationValidators(config);

module.exports = {
  ...validators,
  JUDGMENT_PENDING_STATUS,
  JUDGMENT_STATUSES,
};
