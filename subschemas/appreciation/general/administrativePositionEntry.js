// ج-2 عنصر منصب إداري واحد: المنصب (backend enum — درجته معروضة في الـhint) + إثباته.
const { Schema } = require("mongoose");
const {
  ADMINISTRATIVE_POSITIONS,
} = require("../../../utils/appreciation/general/communityActivities");

const administrativePositionEntrySchema = new Schema({
  _id: { type: Schema.Types.ObjectId, auto: true },
  title: [
    {
      type: String,
      enum: ADMINISTRATIVE_POSITIONS,
    },
  ],
  pdf: { type: String, default: null },
  image: { type: String, default: null },
});

module.exports = administrativePositionEntrySchema;
