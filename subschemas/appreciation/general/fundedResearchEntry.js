// ب-7 عنصر واحد من المشروعات البحثية الممولة أو إنشاء المعامل والمراكز البحثية.
const { Schema } = require("mongoose");

const FUNDED_ROLE_VALUES = [
  "باحث رئيسي في مشروع ممول من أكاديمية البحث العلمي والتكنولوجيا أو جهة دولية",
  "باحث مشارك في مشروع ممول من أكاديمية البحث العلمي والتكنولوجيا أو جهة دولية",
  "مشروع بحثي ممول من الجامعة",
  "إنشاء معمل تخصصي أو مركز بحثي",
];

const fundedResearchEntrySchema = new Schema({
  _id: { type: Schema.Types.ObjectId, auto: true },
  role: { type: String, enum: FUNDED_ROLE_VALUES },
  pdf: { type: String, default: null },
  image: { type: String, default: null },
});

module.exports = fundedResearchEntrySchema;
module.exports.FUNDED_ROLE_VALUES = FUNDED_ROLE_VALUES;
