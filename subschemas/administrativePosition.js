//المناصب الادارية
const { Schema } = require("mongoose");

const administrativePositionSchema = new Schema({
  _id: { type: Schema.Types.ObjectId, auto: true },
  title: [
    {
      type: String,
      enum: [
        "رئيس جامعة",
        "نائب رئيس جامعة",
        "مناصب مرموقة خارج الجامعة",
        "عميد كلية",
        "وكيل كلية",
        "رئيس قسم",
        "مدير برنامج أكاديمي",
      ],
    },
  ],
  pdf: { type: String },
});

module.exports = administrativePositionSchema;
