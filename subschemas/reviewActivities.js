// التحكيم للمجلات العلمية المتخصصة والتحكيم الخارجى للرسائل العلنية وتحكيم الكتب المنشورة بدور نشر دولية والتحكيم للجان العلمية (الترقيات)
const { Schema } = require("mongoose");
const itemFlagSchema = require("./itemFlag");

const reviewActivitiesSchema = new Schema(
  {
    isInternational: itemFlagSchema,
    isLocal: itemFlagSchema,
    isThesis: itemFlagSchema,
    isBook: itemFlagSchema,
    isPromotionCommittee: itemFlagSchema,
  },
  { _id: false },
);

module.exports = reviewActivitiesSchema;
