// مخططات تقييم المحكّم — جائزة الجامعة التقديرية، القطاع العلمي (استمارة 21).
// السقوف من مصدر واحد: utils/appreciation/general/scoringConfig.js

const {
  createEvaluationSchema,
  updateEvaluationSchema,
  updateJudgmentStatusSchema,
  JUDGMENT_PENDING_STATUS,
  JUDGMENT_STATUSES,
} = require("./general/evaluationValidators");

module.exports = {
  createAppreciationEvaluationSchema: createEvaluationSchema,
  updateAppreciationEvaluationSchema: updateEvaluationSchema,
  updateAppreciationJudgmentStatusSchema: updateJudgmentStatusSchema,
  JUDGMENT_PENDING_STATUS,
  JUDGMENT_STATUSES,
};
