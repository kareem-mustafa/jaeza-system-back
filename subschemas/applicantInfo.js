//معلومات المتقدم
const { Schema } = require("mongoose");

const applicantInfoSchema = new Schema(
  {
    fullNameAr: { type: String },
    nationalId: { type: String },
    email: { type: String },
    phone: { type: String },
    faculty: { type: String },
    department: { type: String },
  },
  { _id: false },
);

module.exports = applicantInfoSchema;
