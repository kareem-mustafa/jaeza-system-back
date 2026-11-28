// المؤلفات العلمية المنشورة بدور النشر — القطاع العلمي (PDF + رابط).
const { Schema } = require("mongoose");

const publicationEntrySchema = new Schema({
  _id: { type: Schema.Types.ObjectId, auto: true },
  scope: {
    type: String,
    enum: ["international", "local", "chapter", "review"],
  },
  publishingHousesName: { type: String },
  publisherName: { type: String },
  publishYear: { type: Number },
  link: { type: String },
  pdf: { type: String },
  image: { type: String },
});

module.exports = publicationEntrySchema;
