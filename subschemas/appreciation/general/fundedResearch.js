// المشروعات البحثية الممولة وإنشاء المراكز والمعامل البحثية — القطاع العلمي.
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
