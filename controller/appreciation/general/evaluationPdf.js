// استمارة PDF لجائزة التقديرية — القطاع العلمي (استمارة 21).
const {
  generateAppreciationGeneralReportPDF,
} = require("../../../utils/appreciation/general/evaluationPdf");

const judgeEvaluationPdf = (req, res) =>
  generateAppreciationGeneralReportPDF(req, res);

const supervisorEvaluationPdf = (req, res) =>
  generateAppreciationGeneralReportPDF(req, res);

module.exports = { judgeEvaluationPdf, supervisorEvaluationPdf };
