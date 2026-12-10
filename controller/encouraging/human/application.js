// متحكمات الجائزة التشجيعية للقطاع الإنساني: createApplicationController.
const { createApplicationController } = require("./applicationFactory");
const Application = require("../../../models/encouraging/human/application");
const Evaluation = require("../../../models/encouraging/human/evaluation");
const {
  HUMAN_AWARD_STATUS_VALUES,
} = require("../../../utils/encouraging/human/status");
const {
  HUMAN_REQUIRED_ITEM_FILES,
} = require("../../../config/formRules");

module.exports = createApplicationController({
  Application,
  Evaluation,
  statusValues: HUMAN_AWARD_STATUS_VALUES,
  requiredItemFiles: HUMAN_REQUIRED_ITEM_FILES,
  strictResearchFields: true,
  roleAwareStatuses: true,
  loggerModule: "encouraging/human/application",
});
