// المناصب الإدارية — القطاع العام في التفوق (قائمة مستقلة عن الأنشطة المجتمعية).
const { Schema } = require("mongoose");
const { ADMINISTRATIVE_POSITIONS } = require("../../../utils/superiority/general/references");

const administrativePositionSchema = new Schema({
  _id: { type: Schema.Types.ObjectId, auto: true },
  title: [
    {
      type: String,
      enum: ADMINISTRATIVE_POSITIONS,
    },
  ],
  file: { type: String },
});

module.exports = administrativePositionSchema;
