// التحكيم للمجلات العلمية المتخصصة والتحكيم الخارجى للرسائل العلنية وتحكيم الكتب المنشورة بدور نشر دولية و التحكيم لجان العلمية (النرقيات)
const { Schema } = require("mongoose");
const itemFlagSchema = require("./itemFlag");

const reviewActivitiesSchema = new Schema(
  {
    isInternational: itemFlagSchema,
    isThesis: itemFlagSchema,
    isBook: itemFlagSchema,
  },
  { _id: false },
);

module.exports = reviewActivitiesSchema;
