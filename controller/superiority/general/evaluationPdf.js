// متحكمات جائزة التفوق للقطاع العام: منطق الطلبات.
const { generateSuperiorityGeneralReportPDF } = require("../../../utils/superiority/general/pdf");

const judgeEvaluationPdf = (req, res) => generateSuperiorityGeneralReportPDF(req, res);

const supervisorEvaluationPdf = (req, res) =>
  generateSuperiorityGeneralReportPDF(req, res);

module.exports = { judgeEvaluationPdf, supervisorEvaluationPdf };
