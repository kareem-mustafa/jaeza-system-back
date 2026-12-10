// تحقق Zod لـالجائزة التشجيعية: buildEvaluationValidators.
const config = require("../../utils/encouraging/human/scoring");
const {
  buildEvaluationValidators,
} = require("./human/evaluationValidators");

module.exports = buildEvaluationValidators(config);
