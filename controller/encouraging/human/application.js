// كنترولر طلبات جائزة الجامعة التشجيعية — قطاع العلوم الإنسانية والتربوية والتجارية.
// كل المنطق في المصنع المشترك (controller/encouraging/human/applicationFactory.js)،
// وهنا الربط فقط: موديلات الجائزة + الفاليديشن.

const { createApplicationController } = require("./applicationFactory");
const Application = require("../../../models/encouraging/human/application");
const Evaluation = require("../../../models/encouraging/human/evaluation");
const {
  HUMAN_AWARD_STATUS_VALUES,
} = require("../../../utils/encouraging/human/applicationStatus");
const {
  HUMAN_REQUIRED_ITEM_FILES,
} = require("../../../formRules/encouraging/human");

module.exports = createApplicationController({
  Application,
  Evaluation,
  statusValues: HUMAN_AWARD_STATUS_VALUES,
  requiredItemFiles: HUMAN_REQUIRED_ITEM_FILES,
  strictResearchFields: true,
  roleAwareStatuses: true,
  loggerModule: "encouraging/human/application",
});
