// استمارة PDF لجائزة الجامعة التشجيعية — العلوم الإنسانية.
const {
  generateEncouragingHumanReportPDF,
} = require("../../../utils/evaluationPdf");

const judgeEvaluationPdf = (req, res) =>
  generateEncouragingHumanReportPDF(req, res);

const supervisorEvaluationPdf = (req, res) =>
  generateEncouragingHumanReportPDF(req, res);

module.exports = { judgeEvaluationPdf, supervisorEvaluationPdf };
