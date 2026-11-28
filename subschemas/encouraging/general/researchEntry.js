// عنصر بحث منشور في مجلة دولية — القطاع العلمي (استمارة Z1).
// الحقول: عنوان البحث، اسم المجلة، سنة النشر، الربع، دور الباحث، ومرفقات البحث.
const { Schema } = require("mongoose");
const config = require("../../../utils/encouraging/general/scoringConfig");

const generalResearchEntrySchema = new Schema(
  {
    title: { type: String },
    journalName: { type: String },
    publicationYear: { type: Number },
    quartile: {
      type: String,
      enum: config.enums.quartiles,
    },
    applicantRole: {
      type: String,
      enum: config.enums.applicantRoles,
    },
    attachments: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: true },
);

module.exports = generalResearchEntrySchema;
