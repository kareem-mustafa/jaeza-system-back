// عنصر نشاط مجتمعي/إداري واحد — القطاع العلمي.
const { Schema } = require("mongoose");
const {
  COMMUNITY_ACTIVITY_TITLE_ENUM,
  ADMINISTRATIVE_POSITIONS,
} = require("../../../utils/superiority/general/communityActivities");

const communityActivityEntrySchema = new Schema({
  _id: { type: Schema.Types.ObjectId, auto: true },
  title: [
    {
      type: String,
      enum: COMMUNITY_ACTIVITY_TITLE_ENUM,
    },
  ],
  administrativePosition: {
    type: String,
    enum: ADMINISTRATIVE_POSITIONS,
    default: null,
  },
  count: { type: Number },
  pdf: { type: String },
  image: { type: String },
});

module.exports = communityActivityEntrySchema;
