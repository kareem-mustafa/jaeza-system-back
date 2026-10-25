"use strict";
const { generateEvaluationReportPDF } = require("../../../utils/evalutionPdf");

const judgeEvaluationPdf = (req, res) => generateEvaluationReportPDF(req, res, "Appreciation");
const supervisorEvaluationPdf = (req, res) => generateEvaluationReportPDF(req, res, "Appreciation");

module.exports = { judgeEvaluationPdf, supervisorEvaluationPdf };
