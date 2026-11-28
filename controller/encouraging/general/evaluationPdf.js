// استمارة PDF لجائزة الجامعة التشجيعية — القطاع العلمي.
const { generateEncouragingGeneralReportPDF } = require("../../../utils/encouraging/general/evaluationPdf");

const judgeEvaluationPdf = (req, res) => generateEncouragingGeneralReportPDF(req, res);

const supervisorEvaluationPdf = (req, res) =>
  generateEncouragingGeneralReportPDF(req, res);

module.exports = { judgeEvaluationPdf, supervisorEvaluationPdf };
