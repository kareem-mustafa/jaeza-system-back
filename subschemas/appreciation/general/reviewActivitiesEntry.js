// ب-6 عنصر واحد من التحكيم العلمي (مجلات مفهرسة / رسائل / كتب / لجان الترقيات).
const { Schema } = require("mongoose");

const REVIEW_TYPE_VALUES = [
  "تحكيم أبحاث لمجلة علمية مفهرسة في Scopus أو WoS",
  "تحكيم رسائل علمية",
  "تحكيم كتب لدور النشر الدولية",
  "تحكيم للجان العلمية (لجان الترقيات)",
];

const reviewActivitiesEntrySchema = new Schema({
  _id: { type: Schema.Types.ObjectId, auto: true },
  type: { type: String, enum: REVIEW_TYPE_VALUES },
  pdf: { type: String, default: null },
  image: { type: String, default: null },
});

module.exports = reviewActivitiesEntrySchema;
module.exports.REVIEW_TYPE_VALUES = REVIEW_TYPE_VALUES;
