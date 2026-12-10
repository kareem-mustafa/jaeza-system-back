// تحقيق و ترجمة الكتب
const { Schema } = require("mongoose");

const bookTranslationSchema = new Schema({
  _id: { type: Schema.Types.ObjectId, auto: true },
  title: { type: String },
  file: { type: String },
});

module.exports = bookTranslationSchema;
