// Stub restored from backup reference; does not fix functional bugs in Appreciation.
const EVALUATION_LIMITS = { finalScore: 100 };
const ADMIN_POSITION_POINTS = { assistant: 0.5, associate: 1, professor: 2 };
const calculateGrades = () => ({ evaluation: {}, scoreDetails: {}, researchScores: [] });
const upsertSuggestedGrades = async () => [];
const decorateScoreDetails = () => [];
module.exports = { calculateGrades, upsertSuggestedGrades, decorateScoreDetails, EVALUATION_LIMITS, ADMIN_POSITION_POINTS };
