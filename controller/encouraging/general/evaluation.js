// كنترولر تقييمات جائزة الجامعة التشجيعية — القطاع العلمي.

const { createEvaluationController } = require("./evaluationFactory");
const Application = require("../../../models/encouraging/general/application");
const Evaluation = require("../../../models/encouraging/general/evaluation");
const config = require("../../../utils/encouraging/general/scoringConfig");
const { normalizeEvaluation } = require("../../../utils/encouraging/general/scoringCore");
const { JUDGMENT_PENDING_STATUS } = require("../../../validators/encouraging/generalEvaluationValidators");

module.exports = createEvaluationController({
  Application,
  Evaluation,
  normalizeEvaluation,
  limits: config.limits,
  judgmentPendingStatus: JUDGMENT_PENDING_STATUS,
  loggerModule: "encouraging/general/evaluation",
});
