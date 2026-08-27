//مؤلفات علمية تم نشرها
const { Schema } = require("mongoose");

const publicationEntrySchema = new Schema(
  {
    scope: {
      type: String,
      enum: ["international", "local", "chapter", "review"],
      required: true,
    },
    pdf: { type: String },
    link: { type: String },
    publishingHousesName: { type: String },
    publisherName: { type: String },
    publishYear: { type: Number },
  },
  { _id: false },
);

module.exports = publicationEntrySchema;
