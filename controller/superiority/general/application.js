// متحكمات جائزة التفوق للقطاع العام: createApplicationController.
const { createApplicationController } = require("./applicationFactory");
const Application = require("../../../models/superiority/general/application");
const Evaluation = require("../../../models/superiority/general/evaluation");
const { GENERAL_AWARD_STATUS_VALUES } = require("../../../utils/superiority/general/status");
const { GENERAL_REQUIRED_ITEM_FILES } = require("../../../config/formRules");

module.exports = createApplicationController({
  Application,
  Evaluation,
  statusValues: GENERAL_AWARD_STATUS_VALUES,
  requiredItemFiles: GENERAL_REQUIRED_ITEM_FILES,
  strictResearchFields: false,
  roleAwareStatuses: true,
  loggerModule: "superiority/general/application",
});
