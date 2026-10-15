//مؤلفات علمية تم نشرها
const { Schema } = require("mongoose");

const publicationEntrySchema = new Schema({
  _id: { type: Schema.Types.ObjectId, auto: true },
  scope: {
    type: String,
    enum: ["international", "local", "chapter", "review"],
  },
  pdf: { type: String },
  link: { type: String },
  publishingHousesName: { type: String },
  publisherName: { type: String },
  publishYear: { type: Number },
});

module.exports = publicationEntrySchema;
