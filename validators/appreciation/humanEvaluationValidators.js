// تحقق Zod لـالجائزة التقديرية: buildEvaluationValidators.
const config = require("../../utils/appreciation/human/scoring");
const {
  buildEvaluationValidators,
} = require("./human/evaluationValidators");

module.exports = buildEvaluationValidators(config);
