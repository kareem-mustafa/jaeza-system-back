const { Schema, model } = require("mongoose");
const bcrypt = require("bcrypt");

const userSchema = new Schema(
  {
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      match: [
        /^[^\s@]+@(svu|svnu)\.edu\.eg$/,
        "Email must end with @svu.edu.eg or @svnu.edu.eg",
      ],
    },
    password: {
      type: String,
      required: true,
      minlength: 6,
    },
    username: {
      type: String,
      required: true,
    },
    fullName: {
      type: String,
    },
    phoneNumber: {
      type: String,
      match: /^(01)(0|1|2|5)[0-9]{8}$/,
    },
    role: {
      type: String,
      enum: ["applicant", "judge", "admin", "supervisor"],
      default: "applicant",
    },
    NID: {
      type: String,
      unique: true,
      sparse: true,
      match: [/^\d{14}$/, "NID must be exactly 14 digits"],
    },
    college: {
      type: String,
    },
    department: {
      type: String,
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
userSchema.pre("save", async function (next) {
  if (this.isModified("password")) {
    this.password = await bcrypt.hash(this.password, 10);
  }
  next();
});
module.exports = model("User", userSchema);
