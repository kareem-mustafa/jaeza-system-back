//الانشطة المجتمعية
const { Schema } = require("mongoose");
const {
  COMMUNITY_ACTIVITY_TITLES,
  ADMINISTRATIVE_POSITIONS,
} = require("../utils/communityActivities");

const communityActivityEntrySchema = new Schema({
  _id: { type: Schema.Types.ObjectId, auto: true },
  title: [
    {
      type: String,
      enum: COMMUNITY_ACTIVITY_TITLES,
    },
  ],
  // المنصب الإداري المختار (يظهر بس لما النوع = «مناصب إدارية»)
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
