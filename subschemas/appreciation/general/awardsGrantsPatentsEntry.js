// ب-1 عنصر واحد من الجوائز والمنح وبراءات الاختراع.
const { Schema } = require("mongoose");

const AWARDS_SCOPE_VALUES = ["عالمي", "إقليمي", "محلي"];
const AWARDS_KIND_VALUES = ["جائزة", "منحة", "براءة اختراع"];

const awardsGrantsPatentsEntrySchema = new Schema({
  _id: { type: Schema.Types.ObjectId, auto: true },
  scope: { type: String, enum: AWARDS_SCOPE_VALUES },
  kind: { type: String, enum: AWARDS_KIND_VALUES },
  pdf: { type: String, default: null },
  image: { type: String, default: null },
});

module.exports = awardsGrantsPatentsEntrySchema;
module.exports.AWARDS_SCOPE_VALUES = AWARDS_SCOPE_VALUES;
module.exports.AWARDS_KIND_VALUES = AWARDS_KIND_VALUES;
