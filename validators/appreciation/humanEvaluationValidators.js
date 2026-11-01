// مخططات تقييم المحكّم — جائزة الجامعة التقديرية، العلوم الإنسانية.

const config = require("../../utils/appreciation/human/scoringConfig");
const {
  buildEvaluationValidators,
} = require("../humanAwards/evaluationValidators");

module.exports = buildEvaluationValidators(config);
