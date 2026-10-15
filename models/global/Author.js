// موديل المؤلف: كل مؤلف تابع لمستخدم (owner)، والرقم القومي مينفعش يتكرر عند نفس المستخدم.

const { Schema, model, Types } = require("mongoose");
const { SCIENTIFIC_DEGREES } = require("../../utils/academicDegrees");

/* ================================================================== */
/* المؤلف                                                               */
/* ================================================================== */

const authorSchema = new Schema(
  {
    _id: { type: Types.ObjectId, auto: true },
    // صاحب قايمة المؤلفين
    owner: { type: Types.ObjectId, ref: "User", required: true },

    // هل المؤلف من جامعة قنا، ورقمه القومي (اختياري)
    belongsToQU: { type: Boolean, required: true },
    nationalId: { type: String, trim: true },

    // البيانات الشخصية
    nameAr: { type: String, required: true, trim: true },
    nameEn: { type: String, required: true, trim: true },
    email: { type: String, required: true, trim: true, lowercase: true },

    // الانتماء الأكاديمي
    university: { type: String, trim: true },
    college: { type: String, trim: true },
    department: { type: String, trim: true },

    // الوظيفة والدرجة العلمية
    job: { type: String, required: true, trim: true },
    academicDegree: {
      type: String,
      required: true,
      trim: true,
      enum: SCIENTIFIC_DEGREES,
    },
  },
  { timestamps: true },
);

/* ================================================================== */
/* الفهارس                                                              */
/* ================================================================== */

// قايمة مؤلفات مستخدم (الأحدث أولاً). بتغطي أي بحث بالـ owner لوحده
authorSchema.index({ owner: 1, createdAt: -1 });

// الرقم القومي فريد لكل مستخدم (للمؤلفين اللي ليهم رقم قومي بس)
authorSchema.index(
  { owner: 1, nationalId: 1 },
  {
    unique: true,
    partialFilterExpression: { nationalId: { $type: "string" } },
  },
);

module.exports = model("Author", authorSchema);