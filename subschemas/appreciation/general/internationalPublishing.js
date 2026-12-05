// أ- النشر العلمي الدولي (بند الاستمارة): H-index + الاستشهادات + إثباته.
const { Schema } = require("mongoose");

const internationalPublishingSchema = new Schema({
  _id: { type: Schema.Types.ObjectId, auto: true },
  hIndex: { type: Number, min: 0 },
  citations: { type: Number, min: 0 },
  pdf: { type: String, default: null },
  image: { type: String, default: null },
});

module.exports = internationalPublishingSchema;
