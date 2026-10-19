"use strict";
const { generateEvaluationReportPDF } = require("../../../utils/evalutionPdf");

// نفس الدالة للاتنين، والفرق بييجي من role المستخدم
const judgeEvaluationPdf = (req, res) =>
  generateEvaluationReportPDF(req, res, "Superiority");

const supervisorEvaluationPdf = (req, res) =>
  generateEvaluationReportPDF(req, res, "Superiority");

module.exports = { judgeEvaluationPdf, supervisorEvaluationPdf };