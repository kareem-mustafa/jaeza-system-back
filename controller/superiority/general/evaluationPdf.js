// استمارة PDF لجائزة الجامعة للتفوق — القطاع العلمي.
const { generateSuperiorityGeneralReportPDF } = require("../../../utils/superiority/general/evaluationPdf");

const judgeEvaluationPdf = (req, res) => generateSuperiorityGeneralReportPDF(req, res);

const supervisorEvaluationPdf = (req, res) =>
  generateSuperiorityGeneralReportPDF(req, res);

module.exports = { judgeEvaluationPdf, supervisorEvaluationPdf };
