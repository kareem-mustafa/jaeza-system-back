const { Schema } = require("mongoose");

const itemFlagSchema = new Schema(
  {
    active: { type: Boolean, default: false },
    count: { type: Number },
    pdf: { type: String },
  },
  { _id: false },
);

module.exports = itemFlagSchema;
