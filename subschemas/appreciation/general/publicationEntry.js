// ب-5 عنصر واحد من المؤلفات العلمية المنشورة لدى دور النشر (كتاب دولي/محلي، فصل، مراجعة).
// نفس بنية عنصر المؤلفات في القطاع الإنساني (scope بالإنجليزية + رابط + ملف إثبات).
const { Schema } = require("mongoose");

const PUBLICATION_SCOPE_VALUES = ["international", "local", "chapter", "review"];

const publicationEntrySchema = new Schema({
  _id: { type: Schema.Types.ObjectId, auto: true },
  scope: { type: String, enum: PUBLICATION_SCOPE_VALUES },
  link: { type: String, trim: true, maxlength: 2048, default: null },
  publishingHousesName: { type: String, trim: true, maxlength: 255, default: null },
  publisherName: { type: String, trim: true, maxlength: 255, default: null },
  publishYear: { type: Number, min: 1900, max: 2100 },
  pdf: { type: String, default: null },
  image: { type: String, default: null },
});

module.exports = publicationEntrySchema;
module.exports.PUBLICATION_SCOPE_VALUES = PUBLICATION_SCOPE_VALUES;
