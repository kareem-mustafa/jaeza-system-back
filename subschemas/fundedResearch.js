// الحصول على المشروعات الببحثية الممولة أو انشاء مراكز ومعامل بحثية بالجامعة
const { Schema } = require("mongoose");
const itemFlagSchema = require("./itemFlag");

const fundedResearchSchema = new Schema(
  {
    isMain: itemFlagSchema,
    isParticipant: itemFlagSchema,
    isCenterOrLab: itemFlagSchema,
    isUni: itemFlagSchema,
  },
  { _id: false },
);

module.exports = fundedResearchSchema;
