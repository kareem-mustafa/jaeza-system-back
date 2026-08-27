//المناصب الادارية
const { Schema } = require("mongoose");

const administrativePositionSchema = new Schema(
  {
    title: [{ type: String, enum: [
      'رئيس جامعة',
      'نائب رئيس جامعة',
      'مناصب مرموقة خارج الجامعة',
      'عميد كلية',
      'وكيل كلية',
      'رئيس قسم',
      'مدير برنامج أكاديمي'
    ] },
  ],
    pdf: { type: String },
  },
  { _id: false },
);

module.exports = administrativePositionSchema;
