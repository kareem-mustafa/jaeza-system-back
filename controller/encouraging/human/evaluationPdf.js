// متحكمات الجائزة التشجيعية للقطاع الإنساني: منطق الطلبات.
const {
  generateEncouragingHumanReportPDF,
} = require("../../../utils/encouraging/human/pdf");

const judgeEvaluationPdf = (req, res) =>
  generateEncouragingHumanReportPDF(req, res);

const supervisorEvaluationPdf = (req, res) =>
  generateEncouragingHumanReportPDF(req, res);

module.exports = { judgeEvaluationPdf, supervisorEvaluationPdf };
