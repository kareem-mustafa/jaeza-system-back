// نسخة التقديرية من التحكيم العلمي — نفس الحقول المشتركة زيادة
// «لجنة الترقيات» (isPromotionCommittee) اللي على استمارة التقديرية بس.
// الـ subschema المشتركة (subschemas/reviewActivities.js) متتلمسش.
const { Schema } = require("mongoose");
const itemFlagSchema = require("../../../subschemas/itemFlag");

const reviewActivitiesSchema = new Schema(
  {
    isInternational: itemFlagSchema,
    isThesis: itemFlagSchema,
    isBook: itemFlagSchema,
    isPromotionCommittee: itemFlagSchema,
  },
  { _id: false },
);

module.exports = reviewActivitiesSchema;
