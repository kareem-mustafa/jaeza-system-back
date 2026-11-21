// استمارة PDF لجائزة الجامعة التقديرية — العلوم الإنسانية.
const {
  generateAppreciationHumanReportPDF,
} = require("../../../utils/appreciation/human/evaluationPdf");

const judgeEvaluationPdf = (req, res) =>
  generateAppreciationHumanReportPDF(req, res);

const supervisorEvaluationPdf = (req, res) =>
  generateAppreciationHumanReportPDF(req, res);

module.exports = { judgeEvaluationPdf, supervisorEvaluationPdf };
