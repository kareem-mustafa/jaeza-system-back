const { z } = require("zod");
const {
  requiredError,
  nonEmptyString,
  boolField,
  enumOf,
  objectIdField,
} = require("./zodMessages");

/* ================================================================== */
/* Field schemas                                                        */
/* ================================================================== */

const PASSWORD_MIN = 6;
const PASSWORD_MAX = 128;

const emailSchema = z
  .string({
    error: requiredError(
      "البريد الإلكتروني مطلوب",
      "البريد الإلكتروني يجب أن يكون نصاً",
    ),
  })
  .trim()
  .toLowerCase()
  .min(1, { error: "البريد الإلكتروني مطلوب", abort: true })
  .email({
    error: "صيغة البريد الإلكتروني غير صحيحة (مثال: name@svu.edu.eg)",
    abort: true,
  })
  .regex(
    /^[^\s@]+@([a-z0-9-]+\.)*(svu|svnu)\.edu\.eg$/i,
    "يجب استخدام البريد الجامعي الذي ينتهي بـ svu.edu.eg أو svnu.edu.eg",
  );

/**
 * كلمة مرور جديدة (بنتحقق من الطول). مفيش trim عشان المسافات ممكن تكون جزء منها.
 * @param {string} [label]
 */
const passwordField = (label = "كلمة المرور") =>
  z
    .string({
      error: requiredError(`${label} مطلوبة`, `${label} يجب أن تكون نصاً`),
    })
    .min(1, { error: `${label} مطلوبة`, abort: true })
    .min(PASSWORD_MIN, `${label} قصيرة جداً، يجب ألا تقل عن ${PASSWORD_MIN} أحرف`)
    .max(PASSWORD_MAX, `${label} طويلة جداً، يجب ألا تزيد عن ${PASSWORD_MAX} حرفاً`);

const passwordSchema = passwordField();

const phoneSchema = z
  .string({
    error: requiredError("رقم الهاتف مطلوب", "رقم الهاتف يجب أن يكون نصاً"),
  })
  .trim()
  .min(1, { error: "رقم الهاتف مطلوب", abort: true })
  .regex(
    /^01[0125][0-9]{8}$/,
    "رقم الهاتف غير صالح، يجب أن يكون رقم موبايل مصري من 11 رقماً ويبدأ بـ 010 أو 011 أو 012 أو 015 (مثال: 01012345678)",
  );

const nidSchema = z
  .string({
    error: requiredError("الرقم القومي مطلوب", "الرقم القومي يجب أن يكون نصاً"),
  })
  .trim()
  .min(1, { error: "الرقم القومي مطلوب", abort: true })
  .regex(/^\d{14}$/, "الرقم القومي غير صالح، يجب أن يتكوّن من 14 رقماً بدون مسافات أو حروف");

const otpSchema = z
  .string({
    error: requiredError("رمز التحقق مطلوب", "رمز التحقق يجب أن يكون نصاً"),
  })
  .trim()
  .min(1, { error: "رمز التحقق مطلوب", abort: true })
  .regex(/^\d{6}$/, "رمز التحقق غير صالح، يجب أن يتكوّن من 6 أرقام");

const userIdSchema = objectIdField("معرّف المستخدم");

/** حقول الاسم/الكلية/القسم... (نص مطلوب). */
const requiredText = (label, requiredMsg) => nonEmptyString(label, requiredMsg);

/** نفس اللي فوق بس اختياري، ولو اتبعت لازم يكون مش فاضي. */
const optionalText = (label, emptyMsg) =>
  nonEmptyString(label, emptyMsg, { emptyMsg }).optional();

/* ------------------------------------------------------------------ */
/* College / Department references (ObjectId)                          */
/* ------------------------------------------------------------------ */

const collegeIdSchema = objectIdField("معرّف الكلية");
const departmentIdSchema = objectIdField("معرّف القسم");

/** اختياري: لو مبعتش الـ field خالص مش بنلمسه، ولو اتبعت لازم ObjectId. */
const optionalObjectId = (label) => objectIdField(label).optional();

/* ================================================================== */
/* Registration flow                                                    */
/* ================================================================== */

const firstRegisterSchema = z.object({
  email: emailSchema,
});

const verifyEmailSchema = z.object({
  userId: userIdSchema,
  otp: otpSchema,
});

const secondRegisterSchema = z.object({
  userId: userIdSchema,
  fullName: requiredText("الاسم الكامل", "الاسم الكامل مطلوب"),
  password: passwordSchema,
  phoneNumber: phoneSchema,
  NID: nidSchema,
  college: collegeIdSchema,
  department: departmentIdSchema,
});

const resendOTPSchema = z.object({
  userId: userIdSchema,
});

const loginSchema = z.object({
  email: emailSchema,
  // في تسجيل الدخول مش بنتحقق من الطول، بس نتأكد إنها مش فاضية.
  password: requiredText("كلمة المرور", "كلمة المرور مطلوبة"),
});

/* ================================================================== */
/* Admin-side user management                                           */
/* ================================================================== */

const createApplicantSchema = z.object({
  email: emailSchema,
  fullName: requiredText("الاسم الكامل", "الاسم الكامل مطلوب"),
  password: passwordSchema,
  phoneNumber: phoneSchema,
  NID: nidSchema,
  college: collegeIdSchema,
  department: departmentIdSchema,
});

const createJudgmentSchema = createApplicantSchema;

const createAdminSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  fullName: optionalText("الاسم الكامل", "الاسم الكامل لا يمكن أن يكون فارغاً"),
  phoneNumber: phoneSchema.optional(),
  NID: nidSchema.optional(),
});

const createSupervisorSchema = createAdminSchema;

const updateUserSchema = z.object({
  fullName: optionalText("الاسم الكامل", "الاسم الكامل لا يمكن أن يكون فارغاً"),
  password: passwordSchema.optional(),
  phoneNumber: phoneSchema.optional(),
  NID: nidSchema.optional(),
  college: optionalObjectId("معرّف الكلية"),
  department: optionalObjectId("معرّف القسم"),
  role: enumOf(["applicant", "judge", "admin", "supervisor"], "الدور").optional(),
  isActive: boolField("حالة تفعيل الحساب").optional(),
  isVerified: boolField("حالة التحقق من الحساب").optional(),
});

/* ================================================================== */
/* Password reset                                                       */
/* ================================================================== */

const sendForgotPasswordOTPSchema = z.object({
  email: emailSchema,
});

const verifyResetOTPSchema = z.object({
  userId: userIdSchema,
  otp: otpSchema,
});

const resetPasswordSchema = z.object({
  resetToken: requiredText("رمز الاستعادة", "رمز الاستعادة مطلوب"),
  newpassword: passwordField("كلمة المرور الجديدة"),
});

module.exports = {
  firstRegisterSchema,
  verifyEmailSchema,
  secondRegisterSchema,
  resendOTPSchema,
  loginSchema,
  createApplicantSchema,
  createJudgmentSchema,
  createAdminSchema,
  createSupervisorSchema,
  updateUserSchema,
  sendForgotPasswordOTPSchema,
  verifyResetOTPSchema,
  resetPasswordSchema,
};