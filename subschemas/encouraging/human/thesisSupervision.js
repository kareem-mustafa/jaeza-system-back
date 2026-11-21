// الإشراف على الرسائل العلمية
const { Schema } = require("mongoose");
const itemFlagSchema = require("./itemFlag");

const thesisSupervisionSchema = new Schema(
  {
    isSupervised: itemFlagSchema,
  },
  { _id: false },
);

module.exports = thesisSupervisionSchema;
