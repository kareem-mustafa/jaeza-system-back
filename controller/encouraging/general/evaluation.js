// متحكمات الجائزة التشجيعية للقطاع العام: createEvaluationController.
const { createEvaluationController } = require("./evaluationFactory");
const Application = require("../../../models/encouraging/general/application");
const Evaluation = require("../../../models/encouraging/general/evaluation");
const config = require("../../../utils/encouraging/general/scoring");
const { normalizeEvaluation } = require("../../../utils/encouraging/general/scoring");
const { JUDGMENT_PENDING_STATUS } = require("../../../validators/encouraging/generalEvaluationValidators");

module.exports = createEvaluationController({
  Application,
  Evaluation,
  normalizeEvaluation,
  limits: config.limits,
  judgmentPendingStatus: JUDGMENT_PENDING_STATUS,
  loggerModule: "encouraging/general/evaluation",
});
