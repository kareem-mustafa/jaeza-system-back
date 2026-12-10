// متحكمات الجائزة التقديرية للقطاع العام: منطق الطلبات.
const {
  generateAppreciationGeneralReportPDF,
} = require("../../../utils/appreciation/general/pdf");

const judgeEvaluationPdf = (req, res) =>
  generateAppreciationGeneralReportPDF(req, res);

const supervisorEvaluationPdf = (req, res) =>
  generateAppreciationGeneralReportPDF(req, res);

module.exports = { judgeEvaluationPdf, supervisorEvaluationPdf };
