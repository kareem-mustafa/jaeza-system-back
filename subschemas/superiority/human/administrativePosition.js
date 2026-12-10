//المناصب الادارية
const { Schema } = require("mongoose");
const { ADMINISTRATIVE_POSITIONS } = require("../../../utils/superiority/human/references");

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
