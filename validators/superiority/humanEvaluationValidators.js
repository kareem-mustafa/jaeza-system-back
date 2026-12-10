// تحقق Zod لـجائزة التفوق: buildEvaluationValidators.
const config = require("../../utils/superiority/human/scoring");
const {
  buildEvaluationValidators,
} = require("./human/evaluationValidators");

module.exports = buildEvaluationValidators(config);
