//النشر العلمى فى العلوم و البحث العلمى التطبيقى
const { Schema } = require("mongoose");

const internationalPublishingSchema = new Schema({
  _id: { type: Schema.Types.ObjectId, auto: true },
  hIndex: { type: Number },
  citations: { type: Number },
  image: { type: String },
});

module.exports = internationalPublishingSchema;
