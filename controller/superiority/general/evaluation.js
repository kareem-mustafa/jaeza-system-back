// كنترولر تقييمات جائزة الجامعة للتفوق — القطاع العلمي.

const { createEvaluationController } = require("./evaluationFactory");
const Application = require("../../../models/superiority/general/application");
const Evaluation = require("../../../models/superiority/general/evaluation");
const config = require("../../../utils/superiority/general/scoringConfig");
const { normalizeEvaluation } = require("../../../utils/superiority/general/scoringCore");
const { JUDGMENT_PENDING_STATUS } = require("../../../validators/superiority/generalEvaluationValidators");

module.exports = createEvaluationController({
  Application,
  Evaluation,
  normalizeEvaluation,
  limits: config.limits,
  judgmentPendingStatus: JUDGMENT_PENDING_STATUS,
  loggerModule: "superiority/general/evaluation",
});
