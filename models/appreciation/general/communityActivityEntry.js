// نسخة التقديرية من عنصر النشاط المجتمعي — نفس الحقول مع قائمة العناوين
// الخاصة بالتقديرية (المشتركة + «مشاركة في أعمال إنشائية»).
// الـ subschema المشتركة (subschemas/communityActivityEntry.js) متتلمسش.
const { Schema } = require("mongoose");
const {
  APPRECIATION_COMMUNITY_ACTIVITY_TITLES,
} = require("../../../utils/appreciation/general/communityActivities");

const communityActivityEntrySchema = new Schema({
  _id: { type: Schema.Types.ObjectId, auto: true },
  title: [
    {
      type: String,
      enum: APPRECIATION_COMMUNITY_ACTIVITY_TITLES,
    },
  ],
  count: { type: Number },
  pdf: { type: String },
  image: { type: String },
});

module.exports = communityActivityEntrySchema;
