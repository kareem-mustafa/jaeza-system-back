// كنترولر طلبات جائزة الجامعة التقديرية — قطاع العلوم الإنسانية والتربوية والتجارية.
// كل المنطق في المصنع المشترك (controller/appreciation/human/applicationFactory.js)،
// وهنا الربط فقط: موديلات الجائزة + الفاليديشن + دالة الدرجات المقترحة.

const { createApplicationController } = require("./applicationFactory");
const Application = require("../../../models/appreciation/human/application");
const Evaluation = require("../../../models/appreciation/human/evaluation");
const Grades = require("../../../models/appreciation/human/grades");
const {
  upsertSuggestedGrades,
} = require("../../../utils/appreciation/human/humanGrades");
const {
  HUMAN_AWARD_STATUS_VALUES,
} = require("../../../utils/appreciation/human/applicationStatus");
const {
  HUMAN_REQUIRED_ITEM_FILES,
} = require("../../../formRules/appreciation/human");

module.exports = createApplicationController({
  Application,
  Evaluation,
  Grades,
  statusValues: HUMAN_AWARD_STATUS_VALUES,
  requiredItemFiles: HUMAN_REQUIRED_ITEM_FILES,
  strictResearchFields: true,
  roleAwareStatuses: true,
  upsertSuggestedGrades,
  loggerModule: "appreciation/human/application",
});
