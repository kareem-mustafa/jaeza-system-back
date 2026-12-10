// متحكمات الجائزة التشجيعية للقطاع العام: منطق الطلبات.
const { generateEncouragingGeneralReportPDF } = require("../../../utils/encouraging/general/pdf");

const judgeEvaluationPdf = (req, res) => generateEncouragingGeneralReportPDF(req, res);

const supervisorEvaluationPdf = (req, res) =>
  generateEncouragingGeneralReportPDF(req, res);

module.exports = { judgeEvaluationPdf, supervisorEvaluationPdf };
