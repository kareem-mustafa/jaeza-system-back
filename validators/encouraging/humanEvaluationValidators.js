// مخططات تقييم المحكّم — جائزة الجامعة التشجيعية، العلوم الإنسانية.

const config = require("../../utils/encouraging/human/scoringConfig");
const {
  buildEvaluationValidators,
} = require("./human/evaluationValidators");

module.exports = buildEvaluationValidators(config);
