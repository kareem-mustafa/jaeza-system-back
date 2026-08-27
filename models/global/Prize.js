// نوع الجائزة
const { Schema, model } = require('mongoose');

const prizeSchema = new Schema(
  {
    title: {
      type: String,
      required: true,
      enum: [
        "جائزة الجامعة التقديرية",
        "جائزة الجامعة التشجيعية",
        "جائزة الجامعة للتفوق",
        "جائزة الجامعة للنشر العلمى",
      ],
    },
  },
  { timestamps: true },
);

module.exports = model('Prize', prizeSchema);
