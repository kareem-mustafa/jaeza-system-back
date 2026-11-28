// النشر العلمي الدولي — القطاع العلمي: H-index + الاقتباسات + ملف Scopus.
const { Schema } = require("mongoose");

const internationalPublishingSchema = new Schema({
  _id: { type: Schema.Types.ObjectId, auto: true },
  hIndex: { type: Number },
  citations: { type: Number },
  scopusUrl: { type: String },
  pdf: { type: String },
  image: { type: String },
});

module.exports = internationalPublishingSchema;
