// المناصب الإدارية (شكل قديم — يُحوَّل لنشاط مجتمعي عند الحفظ) — القطاع العلمي.
const { Schema } = require("mongoose");
const { ADMINISTRATIVE_POSITIONS } = require("../../../utils/superiority/general/communityActivities");

const administrativePositionSchema = new Schema({
  _id: { type: Schema.Types.ObjectId, auto: true },
  title: [
    {
      type: String,
      enum: ADMINISTRATIVE_POSITIONS,
    },
  ],
  pdf: { type: String },
});

module.exports = administrativePositionSchema;
