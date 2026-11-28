// مخططات تقييم المحكّم — جائزة الجامعة للتفوق، العلوم الإنسانية.

const config = require("../../utils/superiority/human/scoringConfig");
const {
  buildEvaluationValidators,
} = require("./human/evaluationValidators");

module.exports = buildEvaluationValidators(config);
