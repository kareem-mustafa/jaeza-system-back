const { Schema } = require("mongoose");

const itemFlagSchema = new Schema({
  _id: { type: Schema.Types.ObjectId, auto: true },
  active: { type: Boolean, default: false },
  count: { type: Number },
  // اسم الجهة المانحة/التي تم إجراء البراءة بها — إلزامي لبراءات الاختراع
  issuingBody: { type: String },
  pdf: { type: String },
  image: { type: String },
});

module.exports = itemFlagSchema;
