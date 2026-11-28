// الإشراف على الرسائل العلمية (درجة لكل 3 رسائل) — القطاع العلمي.
const { Schema } = require("mongoose");
const itemFlagSchema = require("./itemFlag");

const thesisSupervisionSchema = new Schema(
  {
    isSupervised: itemFlagSchema,
  },
  { _id: false },
);

module.exports = thesisSupervisionSchema;
