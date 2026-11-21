// كنترولر تقييمات جائزة الجامعة التشجيعية — العلوم الإنسانية.

const { createEvaluationController } = require("./evaluationFactory");
const Application = require("../../../models/encouraging/human/application");
const Evaluation = require("../../../models/encouraging/human/evaluation");
const {
  calculateGrades,
  normalizeEvaluation,
  validateResearchScores,
  decorateScoreDetails,
  EVALUATION_LIMITS,
} = require("../../../utils/encouraging/human/humanGrades");
const {
  JUDGMENT_PENDING_STATUS,
} = require("../../../validators/encouraging/humanEvaluationValidators");

module.exports = createEvaluationController({
  Application,
  Evaluation,
  calculateGrades,
  normalizeEvaluation,
  validateResearchScores,
  decorateScoreDetails,
  limits: EVALUATION_LIMITS,
  judgmentPendingStatus: JUDGMENT_PENDING_STATUS,
  loggerModule: "encouraging/human/evaluation",
});
