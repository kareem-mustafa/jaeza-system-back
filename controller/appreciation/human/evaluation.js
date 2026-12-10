// متحكمات الجائزة التقديرية للقطاع الإنساني: createEvaluationController.
const { createEvaluationController } = require("./evaluationFactory");
const Application = require("../../../models/appreciation/human/application");
const Evaluation = require("../../../models/appreciation/human/evaluation");
const config = require("../../../utils/appreciation/human/scoring");
const { normalizeEvaluation } = require("../../../utils/appreciation/human/scoring");
const {
  JUDGMENT_PENDING_STATUS,
} = require("../../../validators/appreciation/humanEvaluationValidators");

module.exports = createEvaluationController({
  Application,
  Evaluation,
  normalizeEvaluation,
  limits: config.limits,
  judgmentPendingStatus: JUDGMENT_PENDING_STATUS,
  loggerModule: "appreciation/human/evaluation",
});
