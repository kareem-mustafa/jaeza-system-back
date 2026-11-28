// كنترولر تقييمات جائزة الجامعة للتفوق — العلوم الإنسانية.

const { createEvaluationController } = require("./evaluationFactory");
const Application = require("../../../models/superiority/human/application");
const Evaluation = require("../../../models/superiority/human/evaluation");
const config = require("../../../utils/superiority/human/scoringConfig");
const { normalizeEvaluation } = require("../../../utils/superiority/human/scoringCore");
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
