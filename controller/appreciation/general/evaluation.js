// متحكمات الجائزة التقديرية للقطاع العام: createEvaluationController.
const { createEvaluationController } = require("./evaluationFactory");
const Application = require("../../../models/appreciation/general/application");
const Evaluation = require("../../../models/appreciation/general/evaluation");
const config = require("../../../utils/appreciation/general/scoring");
const { normalizeEvaluation } = require("../../../utils/appreciation/general/scoring");
const {
  JUDGMENT_PENDING_STATUS,
} = require("../../../validators/appreciation/generalEvaluationValidators");

module.exports = createEvaluationController({
  Application,
  Evaluation,
  normalizeEvaluation,
  
  limits: config,
  judgmentPendingStatus: JUDGMENT_PENDING_STATUS,
  loggerModule: "appreciation/general/evaluation",
});
