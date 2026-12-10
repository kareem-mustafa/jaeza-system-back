// التحكيم للمجلات العلمية المتخصصة والتحكيم الخارجي للرسائل وتحكيم الكتب — القطاع العلمي.
const { Schema } = require("mongoose");
const itemFlagSchema = require("./itemFlag");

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
