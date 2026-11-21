"use strict";
const { generateEvaluationReportPDF } = require("../../../utils/evaluationPdf");

const judgeEvaluationPdf = (req, res) =>
  generateEvaluationReportPDF(req, res, "Superiority");

const supervisorEvaluationPdf = (req, res) =>
  generateEvaluationReportPDF(req, res, "Superiority");

module.exports = { judgeEvaluationPdf, supervisorEvaluationPdf };