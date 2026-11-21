"use strict";
const { generateEvaluationReportPDF } = require("../../../utils/evaluationPdf");

const judgeEvaluationPdf = (req, res) =>
  generateEvaluationReportPDF(req, res, "Encouraging");

const supervisorEvaluationPdf = (req, res) =>
  generateEvaluationReportPDF(req, res, "Encouraging");

module.exports = { judgeEvaluationPdf, supervisorEvaluationPdf };