// كنترولر تقييمات جائزة الجامعة التشجيعية — العلوم الإنسانية.

const { createEvaluationController } = require("./evaluationFactory");
const Application = require("../../../models/encouraging/human/application");
const Evaluation = require("../../../models/encouraging/human/evaluation");
const config = require("../../../utils/encouraging/human/scoringConfig");
const { normalizeEvaluation } = require("../../../utils/encouraging/human/scoringCore");
const {
  JUDGMENT_PENDING_STATUS,
} = require("../../../validators/encouraging/humanEvaluationValidators");

module.exports = createEvaluationController({
  Application,
  Evaluation,
  normalizeEvaluation,
  limits: config.limits,
  judgmentPendingStatus: JUDGMENT_PENDING_STATUS,
  loggerModule: "encouraging/human/evaluation",
});
