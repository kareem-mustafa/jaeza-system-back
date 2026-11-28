// كنترولر طلبات جائزة الجامعة التقديرية — القطاع العلمي (استمارة 21).
// كل المنطق في المصنع المشترك (controller/appreciation/general/applicationFactory.js)،
// وهنا الربط فقط: موديلات القطاع + السقوف + الحقول المطلوبة.

const { createApplicationController } = require("./applicationFactory");
const Application = require("../../../models/appreciation/general/application");
const Evaluation = require("../../../models/appreciation/general/evaluation");
const {
  GENERAL_AWARD_STATUS_VALUES,
} = require("../../../utils/appreciation/general/applicationStatus");
const {
  GENERAL_REQUIRED_ITEM_FILES,
} = require("../../../formRules/appreciation/general");

module.exports = createApplicationController({
  Application,
  Evaluation,
  statusValues: GENERAL_AWARD_STATUS_VALUES,
  requiredItemFiles: GENERAL_REQUIRED_ITEM_FILES,
  roleAwareStatuses: true,
  loggerModule: "appreciation/general/application",
});
