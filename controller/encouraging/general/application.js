// كنترولر طلبات جائزة الجامعة التشجيعية — القطاع العلمي.
// كل المنطق في المصنع المشترك (controller/encouraging/general/applicationFactory.js)،
// وهنا الربط فقط: موديلات الجائزة + الفاليديشن.

const { createApplicationController } = require("./applicationFactory");
const Application = require("../../../models/encouraging/general/application");
const Evaluation = require("../../../models/encouraging/general/evaluation");
const { GENERAL_AWARD_STATUS_VALUES } = require("../../../utils/encouraging/general/applicationStatus");
const { GENERAL_REQUIRED_ITEM_FILES } = require("../../../formRules/encouraging/general");

module.exports = createApplicationController({
  Application,
  Evaluation,
  statusValues: GENERAL_AWARD_STATUS_VALUES,
  requiredItemFiles: GENERAL_REQUIRED_ITEM_FILES,
  strictResearchFields: false,
  roleAwareStatuses: true,
  loggerModule: "encouraging/general/application",
});
