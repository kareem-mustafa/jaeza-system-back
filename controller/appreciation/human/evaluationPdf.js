const {
  generateAppreciationHumanReportPDF,
} = require("../../../utils/appreciation/human/pdf");

const judgeEvaluationPdf = (req, res) =>
  generateAppreciationHumanReportPDF(req, res);

const supervisorEvaluationPdf = (req, res) =>
  generateAppreciationHumanReportPDF(req, res);

module.exports = { judgeEvaluationPdf, supervisorEvaluationPdf };
