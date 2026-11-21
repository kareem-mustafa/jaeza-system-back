// عنصر ترجمة/تحقيق كتاب واحد (التقديرية — العلوم الإنسانية):
// كل ترجمة ليها عنوان الكتاب ومستند إثبات خاص بها.
const { Schema } = require("mongoose");

const bookTranslationEntrySchema = new Schema({
  _id: { type: Schema.Types.ObjectId, auto: true },
  title: { type: String },
  pdf: { type: String },
  image: { type: String },
});

module.exports = bookTranslationEntrySchema;
