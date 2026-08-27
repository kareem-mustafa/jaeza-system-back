//النشر العلمى فى العلوم و البحث العلمى التطبيقى
const { Schema } = require("mongoose");

const internationalPublishingSchema = new Schema(
  {
    hIndex: { type: Number },
    citations: { type: Number },
    image: { type: String },
  },
  { _id: false },
);

module.exports = internationalPublishingSchema;
