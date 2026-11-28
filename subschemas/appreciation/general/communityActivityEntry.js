// ج-1 عنصر نشاط مجتمعي واحد: النوع (من قائمة موحّدة) + العدّد + إثباته.
// درجة واحدة عن كل نشاط مختلف.
const { Schema } = require("mongoose");
const {
  COMMUNITY_ACTIVITY_TITLE_ENUM,
} = require("../../../utils/appreciation/general/communityActivities");

const communityActivityEntrySchema = new Schema({
  _id: { type: Schema.Types.ObjectId, auto: true },
  title: [
    {
      type: String,
      enum: COMMUNITY_ACTIVITY_TITLE_ENUM,
    },
  ],
  count: { type: Number, min: 0 },
  pdf: { type: String, default: null },
  image: { type: String, default: null },
});

module.exports = communityActivityEntrySchema;
