// ÙƒÙ†ØªØ±ÙˆÙ„Ø± ØªÙ‚ÙŠÙŠÙ…Ø§Øª Ø¬Ø§Ø¦Ø²Ø© Ø§Ù„Ø¬Ø§Ù…Ø¹Ø© Ø§Ù„ØªÙ‚Ø¯ÙŠØ±ÙŠØ© â€” Ø§Ù„Ø¹Ù„ÙˆÙ… Ø§Ù„Ø¥Ù†Ø³Ø§Ù†ÙŠØ©.

const { createEvaluationController } = require("../../humanAwards/evaluationFactory");
const Application = require("../../../models/appreciation/human/application");
const Evaluation = require("../../../models/appreciation/human/evaluation");
const {
  calculateGrades,
  normalizeEvaluation,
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
  upsertSuggestedGrades,
  decorateScoreDetails,
  limits: EVALUATION_LIMITS,
  judgmentPendingStatus: JUDGMENT_PENDING_STATUS,
});
