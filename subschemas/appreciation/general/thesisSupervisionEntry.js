// ب-4 عنصر واحد من الإشراف على الرسائل العلمية (درجة لكل 3 رسائل ماجستير أو دكتوراه).
const { Schema } = require("mongoose");

const THESIS_DEGREE_VALUES = ["ماجستير", "دكتوراه"];

const thesisSupervisionEntrySchema = new Schema({
  _id: { type: Schema.Types.ObjectId, auto: true },
  degree: { type: String, enum: THESIS_DEGREE_VALUES },
  thesesCount: { type: Number, min: 1 },
  pdf: { type: String, default: null },
  image: { type: String, default: null },
});

module.exports = thesisSupervisionEntrySchema;
module.exports.THESIS_DEGREE_VALUES = THESIS_DEGREE_VALUES;
