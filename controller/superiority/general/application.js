// كنترولر طلبات جائزة الجامعة للتفوق — القطاع العلمي.
// كل المنطق في المصنع المشترك (controller/superiority/general/applicationFactory.js)،
// وهنا الربط فقط: موديلات الجائزة + الفاليديشن.

const { createApplicationController } = require("./applicationFactory");
const Application = require("../../../models/superiority/general/application");
const Evaluation = require("../../../models/superiority/general/evaluation");
const { GENERAL_AWARD_STATUS_VALUES } = require("../../../utils/superiority/general/applicationStatus");
const { GENERAL_REQUIRED_ITEM_FILES } = require("../../../formRules/superiority/general");

module.exports = createApplicationController({
  Application,
  Evaluation,
  statusValues: GENERAL_AWARD_STATUS_VALUES,
  requiredItemFiles: GENERAL_REQUIRED_ITEM_FILES,
  strictResearchFields: false,
  roleAwareStatuses: true,
  loggerModule: "superiority/general/application",
});
