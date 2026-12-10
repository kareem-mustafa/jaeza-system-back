// متحكمات جائزة التفوق للقطاع الإنساني: createEvaluationController.
const { createEvaluationController } = require("./evaluationFactory");
const Application = require("../../../models/superiority/human/application");
const Evaluation = require("../../../models/superiority/human/evaluation");
const config = require("../../../utils/superiority/human/scoring");
const { normalizeEvaluation } = require("../../../utils/superiority/human/scoring");
const {
  JUDGMENT_PENDING_STATUS,
} = require("../../../validators/superiority/humanEvaluationValidators");

module.exports = createEvaluationController({
  Application,
  Evaluation,
  normalizeEvaluation,
  limits: config.limits,
  judgmentPendingStatus: JUDGMENT_PENDING_STATUS,
  loggerModule: "superiority/human/evaluation",
});
