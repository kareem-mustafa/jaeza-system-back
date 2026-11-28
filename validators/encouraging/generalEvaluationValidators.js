// مخططات تقييم المحكّم — القطاع العلمي (واجهة مختصرة).
const {
  buildEvaluationValidators,
  JUDGMENT_PENDING_STATUS,
  JUDGMENT_STATUSES,
} = require("./general/evaluationValidators");
const config = require("../../utils/encouraging/general/scoringConfig");

const validators = buildEvaluationValidators(config);

module.exports = {
  ...validators,
  JUDGMENT_PENDING_STATUS,
  JUDGMENT_STATUSES,
};
