// كنترولر طلبات جائزة الجامعة للتفوق — قطاع العلوم الإنسانية والتربوية والتجارية.
// كل المنطق في المصنع المشترك (controller/superiority/human/applicationFactory.js)،
// وهنا الربط فقط: موديلات الجائزة + الفاليديشن.

const { createApplicationController } = require("./applicationFactory");
const Application = require("../../../models/superiority/human/application");
const Evaluation = require("../../../models/superiority/human/evaluation");
const {
  HUMAN_AWARD_STATUS_VALUES,
} = require("../../../utils/superiority/human/applicationStatus");
const {
  HUMAN_REQUIRED_ITEM_FILES,
} = require("../../../formRules/superiority/human");

module.exports = createApplicationController({
  Application,
  Evaluation,
  statusValues: HUMAN_AWARD_STATUS_VALUES,
  requiredItemFiles: HUMAN_REQUIRED_ITEM_FILES,
  strictResearchFields: true,
  roleAwareStatuses: true,
  loggerModule: "superiority/human/application",
});
