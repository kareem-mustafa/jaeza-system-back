// كنترولر طلبات جائزة الجامعة التشجيعية — قطاع العلوم الإنسانية والتربوية والتجارية.
// كل المنطق في المصنع المشترك (controller/humanAwards/applicationFactory.js)،
// وهنا الربط فقط: موديلات الجائزة + الفاليديشن + دالة الدرجات المقترحة.

const { createApplicationController } = require("../../humanAwards/applicationFactory");
const Application = require("../../../models/encouraging/human/application");
const Evaluation = require("../../../models/encouraging/human/evaluation");
const Grades = require("../../../models/encouraging/human/grades");
const {
  upsertSuggestedGrades,
} = require("../../../utils/encouraging/human/humanGrades");
const {
  ENCOURAGING_STATUS_VALUES,
} = require("../../../utils/applicationStatus");
const {
  HUMAN_REQUIRED_ITEM_FILES,
} = require("../../../config/formRules");

module.exports = createApplicationController({
  Application,
  Evaluation,
  Grades,
  statusValues: ENCOURAGING_STATUS_VALUES,
  requiredItemFiles: HUMAN_REQUIRED_ITEM_FILES,
  upsertSuggestedGrades,
});
