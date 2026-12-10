// متحكمات جائزة التفوق للقطاع العام: createEvaluationController.
const { createEvaluationController } = require("./evaluationFactory");
const Application = require("../../../models/superiority/general/application");
const Evaluation = require("../../../models/superiority/general/evaluation");
const config = require("../../../utils/superiority/general/scoring");
const { normalizeEvaluation } = require("../../../utils/superiority/general/scoring");
const { JUDGMENT_PENDING_STATUS } = require("../../../validators/superiority/generalEvaluationValidators");

module.exports = createEvaluationController({
  Application,
  Evaluation,
  normalizeEvaluation,
  limits: config.limits,
  judgmentPendingStatus: JUDGMENT_PENDING_STATUS,
  loggerModule: "superiority/general/evaluation",
});
