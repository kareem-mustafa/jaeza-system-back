// علم العنصر الواحد: مفعّل + العدد + الملف — القطاع العلمي.
const { Schema } = require("mongoose");

const itemFlagSchema = new Schema({
  _id: { type: Schema.Types.ObjectId, auto: true },
  active: { type: Boolean, default: false },
  count: { type: Number },
  file: { type: String },
});

module.exports = itemFlagSchema;
