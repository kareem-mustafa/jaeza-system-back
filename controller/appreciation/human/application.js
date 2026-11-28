// كنترولر طلبات جائزة الجامعة التقديرية — قطاع العلوم الإنسانية والتربوية والتجارية.
// كل المنطق في المصنع المشترك (controller/appreciation/human/applicationFactory.js)،
// وهنا الربط فقط: موديلات الجائزة + الفاليديشن.

const { createApplicationController } = require("./applicationFactory");
const Application = require("../../../models/appreciation/human/application");
const Evaluation = require("../../../models/appreciation/human/evaluation");
const {
  HUMAN_AWARD_STATUS_VALUES,
} = require("../../../utils/appreciation/human/applicationStatus");
const {
  HUMAN_REQUIRED_ITEM_FILES,
} = require("../../../formRules/appreciation/human");

module.exports = createApplicationController({
  Application,
  Evaluation,
  statusValues: HUMAN_AWARD_STATUS_VALUES,
  requiredItemFiles: HUMAN_REQUIRED_ITEM_FILES,
  strictResearchFields: true,
  roleAwareStatuses: true,
  loggerModule: "appreciation/human/application",
});
