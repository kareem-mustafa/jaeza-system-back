// تحقيق و ترجمة الكتب
const { Schema } = require("mongoose");

const bookTranslationSchema = new Schema({
  _id: { type: Schema.Types.ObjectId, auto: true },
  count: { type: Number },
  pdf: { type: String },
  image: { type: String },
});

module.exports = bookTranslationSchema;
