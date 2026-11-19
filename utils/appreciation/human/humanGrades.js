// واجهة درجات جائزة الجامعة التقديرية — العلوم الإنسانية.
// كل الحساب في المحرّك المشترك، والسقوف في scoringConfig.js.

const config = require("./scoringConfig");
const core = require("../../humanAwards/scoringCore");

const calculateGrades = (application) => core.calculateHumanGrades(application, config);
const normalizeResearchScores = (input, application) =>
  core.normalizeResearchScores(input, application, config);
const normalizeEvaluation = (input, application) =>
  core.normalizeEvaluation(input, application, config);
const validateResearchScores = (input, application) =>
  core.validateResearchScores(input, application, config);
const decorateScoreDetails = (details) => core.decorateScoreDetails(details, config);
const upsertSuggestedGrades = (application) => {
  // Lazy-require to avoid circular dependency (this model file requires us).
  const GradesModel = require("../../../models/appreciation/human/grades");
  return core.upsertSuggestedGrades(application, config, { GradesModel });
};

module.exports = {
  CONFIG: config,
  EVALUATION_LIMITS: config.limits,
  RESEARCH_SCORE_LIMITS: {
    researchScore: config.researchDetail.maxResearchScore,
    councilResearchScore:
      config.researchDetail.councilMaxResearchScore ??
      config.researchDetail.maxResearchScore,
    researcherRoleScore: config.researchDetail.maxRoleScore,
  },
  calculateGrades,
  normalizeResearchScores,
  normalizeEvaluation,
  validateResearchScores,
  decorateScoreDetails,
  upsertSuggestedGrades,
};
