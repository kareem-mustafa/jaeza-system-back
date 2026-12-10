// نموذج Mongoose لـمشترك: model User، الحقول: _id، university، college، department، email، password، fullName، scientificDegree.
const { Schema, model, Types } = require("mongoose");
const bcrypt = require("bcryptjs");
const { SCIENTIFIC_DEGREES } = require("../../utils/academicDegrees");

const userSchema = new Schema(
  {
    _id: { type: Types.ObjectId, auto: true },
    university: {
      type: Types.ObjectId,
      ref: "University",
    },
    college: {
      type: Types.ObjectId,
      ref: "College",
    },
    department: {
      type: Types.ObjectId,
      ref: "Department",
    },
    email: {
      type: String,
      required: [true, "البريد الإلكتروني مطلوب"],
      unique: true,
      lowercase: true,
      trim: true,
      match: [
        /^[^\s@]+@([a-z0-9-]+\.)*(svu|svnu)\.edu\.eg$/i,
        "يجب استخدام البريد الجامعي الذي ينتهي بـ svu.edu.eg أو svnu.edu.eg",
      ],
    },
    password: {
      type: String,
      required: [true, "كلمة المرور مطلوبة"],
      minlength: [6, "كلمة المرور يجب ألا تقل عن 6 أحرف"],
    },
    fullName: {
      type: String,
    },
    scientificDegree: {
      type: String,
      enum: { values: SCIENTIFIC_DEGREES, message: "الدرجة العلمية غير صالحة" },
      trim: true,
    },
    phoneNumber: {
      type: String,
      match: [/^01[0125][0-9]{8}$/, "رقم الهاتف غير صالح"],
    },
    role: {
      type: String,
      enum: {
        values: ["applicant", "judge", "admin", "supervisor"],
        message: "الدور غير صالح",
      },
      default: "applicant",
    },
    NID: {
      type: String,
      unique: true,
      sparse: true,
      match: [/^\d{14}$/, "الرقم القومي يجب أن يتكوّن من 14 رقماً"],
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    isVerified: {
      type: Boolean,
      default: false,
    },
  },
  { timestamps: true },
);

userSchema.index({ createdAt: -1 });
userSchema.index({ role: 1, createdAt: -1 });
userSchema.index({ university: 1 });
userSchema.index({ college: 1 });
userSchema.index({ department: 1 });

userSchema.pre("save", async function () {
  if (this.isModified("password")) {
    this.password = await bcrypt.hash(this.password, 10);
  }
});

module.exports = model("User", userSchema);
