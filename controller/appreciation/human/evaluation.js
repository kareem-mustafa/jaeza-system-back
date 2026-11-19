// كنترولر تقييمات جائزة الجامعة التقديرية — العلوم الإنسانية.

const { createEvaluationController } = require("../../humanAwards/evaluationFactory");
const Application = require("../../../models/appreciation/human/application");
const Evaluation = require("../../../models/appreciation/human/evaluation");
const {
  calculateGrades,
  normalizeEvaluation,
  validateResearchScores,
  upsertSuggestedGrades,
  decorateScoreDetails,
  EVALUATION_LIMITS,
} = require("../../../utils/appreciation/human/humanGrades");
const {
  JUDGMENT_PENDING_STATUS,
} = require("../../../validators/appreciation/humanEvaluationValidators");

module.exports = createEvaluationController({
  Application,
  Evaluation,
  calculateGrades,
  normalizeEvaluation,
  validateResearchScores,
  upsertSuggestedGrades,
  decorateScoreDetails,
  limits: EVALUATION_LIMITS,
  judgmentPendingStatus: JUDGMENT_PENDING_STATUS,
});
