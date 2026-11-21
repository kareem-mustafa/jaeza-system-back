"use strict";
const { generateEvaluationReportPDF } = require("../../../utils/evaluationPdf");

const judgeEvaluationPdf = (req, res) => generateEvaluationReportPDF(req, res, "Appreciation");
const supervisorEvaluationPdf = (req, res) => generateEvaluationReportPDF(req, res, "Appreciation");

module.exports = { judgeEvaluationPdf, supervisorEvaluationPdf };
