// ÙƒÙ†ØªØ±ÙˆÙ„Ø± ØªÙ‚ÙŠÙŠÙ…Ø§Øª Ø¬Ø§Ø¦Ø²Ø© Ø§Ù„Ø¬Ø§Ù…Ø¹Ø© Ø§Ù„ØªØ´Ø¬ÙŠØ¹ÙŠØ© â€” Ø§Ù„Ø¹Ù„ÙˆÙ… Ø§Ù„Ø¥Ù†Ø³Ø§Ù†ÙŠØ©.

const { createEvaluationController } = require("../../humanAwards/evaluationFactory");
const Application = require("../../../models/encouraging/human/application");
const Evaluation = require("../../../models/encouraging/human/evaluation");
const {
  calculateGrades,
  normalizeEvaluation,
  upsertSuggestedGrades,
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
  upsertSuggestedGrades,
  decorateScoreDetails,
  limits: EVALUATION_LIMITS,
  judgmentPendingStatus: JUDGMENT_PENDING_STATUS,
});
