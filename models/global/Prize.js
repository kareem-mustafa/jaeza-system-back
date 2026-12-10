// نموذج Mongoose لـمشترك: model Prize، الحقول: _id، title.
const { Schema, model } = require('mongoose');

const prizeSchema = new Schema(
  {
    _id: { type: Schema.Types.ObjectId, auto: true },
    title: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      enum: [
        "جائزة الجامعة التقديرية",
        "جائزة الجامعة التشجيعية",
        "جائزة الجامعة للتفوق",
        "جائزة مساهمة تكليف النشر العلمى",
      ],
    },
  },
  { timestamps: true },
);

module.exports = model('Prize', prizeSchema);