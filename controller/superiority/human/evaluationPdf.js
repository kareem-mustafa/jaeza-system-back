const {
  generateSuperiorityHumanReportPDF,
} = require("../../../utils/superiority/human/pdf");

const judgeEvaluationPdf = (req, res) =>
  generateSuperiorityHumanReportPDF(req, res);

const supervisorEvaluationPdf = (req, res) =>
  generateSuperiorityHumanReportPDF(req, res);

module.exports = { judgeEvaluationPdf, supervisorEvaluationPdf };
