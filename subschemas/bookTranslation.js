// تحقيق و ترجمة الكتب
const { Schema } = require("mongoose");

const bookTranslationSchema = new Schema(
  {
    count: { type: Number },
    pdf: { type: String },
  },
  { _id: false },
);

module.exports = bookTranslationSchema;
