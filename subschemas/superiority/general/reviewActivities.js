// التحكيم للمجلات العلمية المتخصصة والتحكيم الخارجي للرسائل وتحكيم الكتب — القطاع العلمي.
const { Schema } = require("mongoose");
const itemFlagSchema = require("./itemFlag");

const reviewActivitiesSchema = new Schema(
  {
    // تحكيم مجلة مفهرسة في Scopus/WOS (0.5)
    isInternational: itemFlagSchema,
    // تحكيم رسالة علمية (0.5)
    isThesis: itemFlagSchema,
    // تحكيم كتاب منشور بدور نشر دولية (0.5)
    isBook: itemFlagSchema,
  },
  { _id: false },
);

module.exports = reviewActivitiesSchema;
