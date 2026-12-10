// متحكمات الجائزة التقديرية للقطاع العام: createApplicationController.
const { createApplicationController } = require("./applicationFactory");
const Application = require("../../../models/appreciation/general/application");
const Evaluation = require("../../../models/appreciation/general/evaluation");
const {
  GENERAL_AWARD_STATUS_VALUES,
} = require("../../../utils/appreciation/general/status");
const {
  GENERAL_REQUIRED_ITEM_FILES,
} = require("../../../config/formRules");

module.exports = createApplicationController({
  Application,
  Evaluation,
  statusValues: GENERAL_AWARD_STATUS_VALUES,
  requiredItemFiles: GENERAL_REQUIRED_ITEM_FILES,
  roleAwareStatuses: true,
  loggerModule: "appreciation/general/application",
});
