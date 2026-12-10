// المؤلفات العلمية المنشورة بدور النشر للقطاع العام: file للملف وlink للرابط.
const { Schema } = require("mongoose");

const publicationSchema = new Schema({
  _id: { type: Schema.Types.ObjectId, auto: true },
  scope: {
    type: String,
    enum: ["international", "local", "chapter", "review"],
  },
  file: { type: String },
  link: { type: String },
  publishingHousesName: { type: String },
  publisherName: { type: String },
  publishYear: { type: Number },
});

module.exports = publicationSchema;
