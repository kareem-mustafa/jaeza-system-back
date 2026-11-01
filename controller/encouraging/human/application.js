// ÙƒÙ†ØªØ±ÙˆÙ„Ø± Ø·Ù„Ø¨Ø§Øª Ø¬Ø§Ø¦Ø²Ø© Ø§Ù„Ø¬Ø§Ù…Ø¹Ø© Ø§Ù„ØªØ´Ø¬ÙŠØ¹ÙŠØ© â€” Ø§Ù„Ø¹Ù„ÙˆÙ… Ø§Ù„Ø¥Ù†Ø³Ø§Ù†ÙŠØ©.
// ÙƒÙ„ Ø§Ù„Ù…Ù†Ø·Ù‚ ÙÙŠ Ø§Ù„Ù…ØµÙ†Ø¹ Ø§Ù„Ù…Ø´ØªØ±ÙƒØŒ ÙˆÙ‡Ù†Ø§ Ø§Ù„Ø±Ø¨Ø· Ø¨Ù…ÙˆØ¯ÙŠÙ„Ø§Øª Ø§Ù„Ø¬Ø§Ø¦Ø²Ø© ÙˆÙØ§Ù„ÙŠØ¯ÙŠØ´Ù†Ù‡Ø§.

const { createApplicationController } = require("../../humanAwards/applicationFactory");
const Application = require("../../../models/encouraging/human/application");
const Evaluation = require("../../../models/encouraging/human/evaluation");
const Grades = require("../../../models/encouraging/human/grades");
const {
  upsertSuggestedGrades,
} = require("../../../utils/encouraging/human/humanGrades");
const {
  isInvalidPageRange,
} = require("../../../validators/encouraging/humanApplicationValidators");
const {
  ENCOURAGING_STATUS_VALUES,
} = require("../../../utils/applicationStatus");
const {
  HUMAN_REQUIRED_TEXT_FIELDS,
  HUMAN_REQUIRED_ITEM_FILES,
} = require("../../../config/formRules");

module.exports = createApplicationController({
  Application,
  Evaluation,
  Grades,
  statusValues: ENCOURAGING_STATUS_VALUES,
  requiredTextFields: HUMAN_REQUIRED_TEXT_FIELDS,
  requiredItemFiles: HUMAN_REQUIRED_ITEM_FILES,
  upsertSuggestedGrades,
  isInvalidPageRange,
});
