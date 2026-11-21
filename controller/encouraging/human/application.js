// كنترولر طلبات جائزة الجامعة التشجيعية — قطاع العلوم الإنسانية والتربوية والتجارية.
// كل المنطق في المصنع المشترك (controller/encouraging/human/applicationFactory.js)،
// وهنا الربط فقط: موديلات الجائزة + الفاليديشن + دالة الدرجات المقترحة.

const { createApplicationController } = require("./applicationFactory");
const Application = require("../../../models/encouraging/human/application");
const Evaluation = require("../../../models/encouraging/human/evaluation");
const Grades = require("../../../models/encouraging/human/grades");
const {
  upsertSuggestedGrades,
} = require("../../../utils/encouraging/human/humanGrades");
const {
  HUMAN_AWARD_STATUS_VALUES,
} = require("../../../utils/encouraging/human/applicationStatus");
const {
  HUMAN_REQUIRED_ITEM_FILES,
} = require("../../../formRules/encouraging/human");

module.exports = createApplicationController({
  Application,
  Evaluation,
  Grades,
  statusValues: HUMAN_AWARD_STATUS_VALUES,
  requiredItemFiles: HUMAN_REQUIRED_ITEM_FILES,
  strictResearchFields: true,
  roleAwareStatuses: true,
  upsertSuggestedGrades,
  loggerModule: "encouraging/human/application",
});
