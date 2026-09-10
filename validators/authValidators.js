const { z } = require("zod");

/* ------------------------------- الحقول المشتركة ------------------------------ */

const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email("البريد الإلكتروني غير صالح")
  .regex(/^[^\s@]+@(svu|svnu)\.edu\.eg$/, "البريد الإلكتروني يجب أن ينتهي بـ svu.edu.eg أو svnu.edu.eg");

const passwordSchema = z
  .string()
  .min(6, "كلمة المرور يجب أن تكون 6 أحرف على الأقل");

const phoneSchema = z
  .string()
  .trim()
  .regex(/^(01)(0|1|2|5)[0-9]{8}$/, "رقم الهاتف غير صالح");

const nidSchema = z
  .string()
  .trim()
  .regex(/^\d{14}$/, "الرقم القومي يجب أن يكون 14 رقم");

const otpSchema = z
  .string()
  .trim()
  .regex(/^\d{6}$/, "رمز التحقق غير صحيح");

// mongoose ObjectId (24 hex char) - بيمنع الـ 500 لو حد بعت userId غلط الصيغة
const objectIdSchema = z
  .string()
  .trim()
  .regex(/^[0-9a-fA-F]{24}$/, "المعرف غير صالح");

const nonEmptyString = (msg) => z.string().trim().min(1, msg);

/* --------------------------------- الـ Schemas -------------------------------- */

const firstRegisterSchema = z.object({
  email: emailSchema,
});

const verifyEmailSchema = z.object({
  userId: objectIdSchema,
  otp: otpSchema,
});

const secondRegisterSchema = z.object({
  userId: objectIdSchema,
  username: nonEmptyString("اسم المستخدم مطلوب"),
  fullName: nonEmptyString("الاسم الكامل مطلوب"),
  password: passwordSchema,
  phoneNumber: phoneSchema,
  NID: nidSchema,
  college: nonEmptyString("الكلية مطلوبة"),
  department: nonEmptyString("القسم مطلوب"),
});

const resendOTPSchema = z.object({
  userId: objectIdSchema,
});

const loginSchema = z.object({
  email: emailSchema,
  password: nonEmptyString("كلمة المرور مطلوبة"),
});

// نفس حقول secondRegister بس من غير userId + email بدل ما يكون موجود مسبقًا
const createApplicantSchema = z.object({
  email: emailSchema,
  username: nonEmptyString("اسم المستخدم مطلوب").optional(),
  fullName: nonEmptyString("الاسم الكامل مطلوب"),
  password: passwordSchema,
  phoneNumber: phoneSchema,
  NID: nidSchema,
  college: nonEmptyString("الكلية مطلوبة"),
  department: nonEmptyString("القسم مطلوب"),
});

// نفس شكل applicant بالظبط (create-judger في الـ docs)
const createJudgmentSchema = createApplicantSchema;

const createAdminSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  username: nonEmptyString("اسم المستخدم لا يمكن أن يكون فارغًا").optional(),
  fullName: nonEmptyString("الاسم الكامل مطلوب").optional(),
  phoneNumber: phoneSchema.optional(),
  NID: nidSchema.optional(),
});

const createSupervisorSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  username: nonEmptyString("اسم المستخدم لا يمكن أن يكون فارغًا").optional(),
  fullName: nonEmptyString("الاسم الكامل مطلوب").optional(),
  phoneNumber: phoneSchema.optional(),
  NID: nidSchema.optional(),
});

// كل الحقول اختيارية - partial update، ونفس التحقق من role بيفضل جوه الكونترولر
const updateUserSchema = z.object({
  username: nonEmptyString("اسم المستخدم لا يمكن أن يكون فارغًا").optional(),
  fullName: nonEmptyString("الاسم الكامل لا يمكن أن يكون فارغًا").optional(),
  password: passwordSchema.optional(),
  phoneNumber: phoneSchema.optional(),
  NID: nidSchema.optional(),
  college: nonEmptyString("الكلية لا يمكن أن تكون فارغة").optional(),
  department: nonEmptyString("القسم لا يمكن أن يكون فارغًا").optional(),
  role: z.enum(["applicant", "judge", "admin", "supervisor"], {
    errorMap: () => ({ message: "الدور غير صالح" }),
  }).optional(),
});

const sendForgotPasswordOTPSchema = z.object({
  email: emailSchema,
});

const verifyResetOTPSchema = z.object({
  userId: objectIdSchema,
  otp: otpSchema,
});

const resetPasswordSchema = z.object({
  resetToken: nonEmptyString("resetToken مطلوب"),
  newpassword: passwordSchema,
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