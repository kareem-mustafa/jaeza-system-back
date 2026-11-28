// كنترولر تقييمات جائزة الجامعة التقديرية — القطاع العلمي (استمارة 21).

const { createEvaluationController } = require("./evaluationFactory");
const Application = require("../../../models/appreciation/general/application");
const Evaluation = require("../../../models/appreciation/general/evaluation");
const config = require("../../../utils/appreciation/general/scoringConfig");
const { normalizeEvaluation } = require("../../../utils/appreciation/general/scoringCore");
const {
  JUDGMENT_PENDING_STATUS,
} = require("../../../validators/appreciation/generalEvaluationValidators");

module.exports = createEvaluationController({
  Application,
  Evaluation,
  normalizeEvaluation,
  // الإعدادات الكاملة (السقوف والبنود) — normalizeEvaluation بيقرأ منها limits والبنود
  limits: config,
  judgmentPendingStatus: JUDGMENT_PENDING_STATUS,
  loggerModule: "appreciation/general/evaluation",
});
