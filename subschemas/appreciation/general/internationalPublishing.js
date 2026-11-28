// أ- النشر العلمي الدولي (بند الاستمارة): H-index + الاستشهادات + موقع Scopus وإثباته.
const { Schema } = require("mongoose");

const internationalPublishingSchema = new Schema({
  _id: { type: Schema.Types.ObjectId, auto: true },
  hIndex: { type: Number, min: 0 },
  citations: { type: Number, min: 0 },
  scopusUrl: { type: String, trim: true, maxlength: 2048, default: null },
  pdf: { type: String, default: null },
  image: { type: String, default: null },
});

module.exports = internationalPublishingSchema;
