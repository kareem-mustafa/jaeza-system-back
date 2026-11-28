// استمارة PDF لجائزة الجامعة للتفوق — العلوم الإنسانية.
const {
  generateSuperiorityHumanReportPDF,
} = require("../../../utils/superiority/human/evaluationPdf");

const judgeEvaluationPdf = (req, res) =>
  generateSuperiorityHumanReportPDF(req, res);

const supervisorEvaluationPdf = (req, res) =>
  generateSuperiorityHumanReportPDF(req, res);

module.exports = { judgeEvaluationPdf, supervisorEvaluationPdf };
