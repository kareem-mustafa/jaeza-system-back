// المشروعات البحثية الممولة وإنشاء المراكز والمعامل البحثية — القطاع العلمي.
const { Schema } = require("mongoose");
const itemFlagSchema = require("./itemFlag");

const fundedResearchSchema = new Schema(
  {
    // باحث رئيسي (1)
    isMain: itemFlagSchema,
    // مشارك (0.5)
    isParticipant: itemFlagSchema,
    // معمل/مركز بحثي متخصص (2)
    isCenterOrLab: itemFlagSchema,
  },
  { _id: false },
);

module.exports = fundedResearchSchema;
