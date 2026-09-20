const { z } = require("zod");


const emailSchema = z
  .string({ invalid_type_error: "البريد الإلكتروني يجب أن يكون نصاً" })
  .trim()
  .toLowerCase()
  .min(1, "البريد الإلكتروني مطلوب")
  .email("البريد الإلكتروني غير صالح")
  .regex(/^[^\s@]+@(svu|svnu)\.edu\.eg$/, "البريد الإلكتروني يجب أن ينتهي بـ @svu.edu.eg أو @svnu.edu.eg");

const passwordSchema = z
  .string({ invalid_type_error: "كلمة المرور يجب أن تكون نصاً" })
  .min(6, "كلمة المرور يجب أن تكون 6 أحرف على الأقل");

const phoneSchema = z
  .string({ invalid_type_error: "رقم الهاتف يجب أن يكون نصاً" })
  .trim()
  .regex(/^(01)(0|1|2|5)[0-9]{8}$/, "رقم الهاتف غير صالح (يجب أن يبدأ بـ 010، 011، 012، 015 ويتبعه 8 أرقام)");

const nidSchema = z
  .string({ invalid_type_error: "الرقم القومي يجب أن يكون نصاً" })
  .trim()
  .regex(/^\d{14}$/, "الرقم القومي يجب أن يكون 14 رقماً");

const otpSchema = z
  .string({ invalid_type_error: "رمز التحقق يجب أن يكون نصاً" })
  .trim()
  .regex(/^\d{6}$/, "رمز التحقق يجب أن يكون 6 أرقام");

const objectIdSchema = z
  .string({ invalid_type_error: "المعرّف يجب أن يكون نصاً" })
  .trim()
  .regex(/^[0-9a-fA-F]{24}$/, "المعرّف غير صالح (يجب أن يكون 24 حرفاً هكساديسيمال)");


const nonEmptyString = (label, requiredMsg) =>
  z
    .string({ invalid_type_error: `${label} يجب أن يكون نصاً` })
    .trim()
    .min(1, requiredMsg);



const firstRegisterSchema = z.object({
  email: emailSchema,
});

const verifyEmailSchema = z.object({
  userId: objectIdSchema,
  otp: otpSchema,
});

const secondRegisterSchema = z.object({
  userId: objectIdSchema,
  username: nonEmptyString("اسم المستخدم", "اسم المستخدم مطلوب"),
  fullName: nonEmptyString("الاسم الكامل", "الاسم الكامل مطلوب"),
  password: passwordSchema,
  phoneNumber: phoneSchema,
  NID: nidSchema,
  college: nonEmptyString("الكلية", "الكلية مطلوبة"),
  department: nonEmptyString("القسم", "القسم مطلوب"),
});

const resendOTPSchema = z.object({
  userId: objectIdSchema,
});

const loginSchema = z.object({
  email: emailSchema,
  password: nonEmptyString("كلمة المرور", "كلمة المرور مطلوبة"),
});



const createApplicantSchema = z.object({
  email: emailSchema,
  username: nonEmptyString("اسم المستخدم", "اسم المستخدم مطلوب").optional(),
  fullName: nonEmptyString("الاسم الكامل", "الاسم الكامل مطلوب"),
  password: passwordSchema,
  phoneNumber: phoneSchema,
  NID: nidSchema,
  college: nonEmptyString("الكلية", "الكلية مطلوبة"),
  department: nonEmptyString("القسم", "القسم مطلوب"),
});

const createJudgmentSchema = createApplicantSchema;

const createAdminSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  username: nonEmptyString("اسم المستخدم", "اسم المستخدم لا يمكن أن يكون فارغًا").optional(),
  fullName: nonEmptyString("الاسم الكامل", "الاسم الكامل مطلوب").optional(),
  phoneNumber: phoneSchema.optional(),
  NID: nidSchema.optional(),
});

const createSupervisorSchema = createAdminSchema;

const updateUserSchema = z.object({
  username: nonEmptyString("اسم المستخدم", "اسم المستخدم لا يمكن أن يكون فارغًا").optional(),
  fullName: nonEmptyString("الاسم الكامل", "الاسم الكامل لا يمكن أن يكون فارغًا").optional(),
  password: passwordSchema.optional(),
  phoneNumber: phoneSchema.optional(),
  NID: nidSchema.optional(),
  college: nonEmptyString("الكلية", "الكلية لا يمكن أن تكون فارغة").optional(),
  department: nonEmptyString("القسم", "القسم لا يمكن أن يكون فارغًا").optional(),
  role: z
    .enum(["applicant", "judge", "admin", "supervisor"], {
      errorMap: () => ({
        message: "الدور غير صالح (يجب أن يكون: applicant، judge، admin، supervisor)",
      }),
    })
    .optional(),
  isActive: z
    .boolean({ invalid_type_error: "الحالة يجب أن تكون صحيحة أو خاطئة" })
    .optional(),
  isVerified: z
    .boolean({ invalid_type_error: "حالة التحقق يجب أن تكون صحيحة أو خاطئة" })
    .optional(),
});


const sendForgotPasswordOTPSchema = z.object({
  email: emailSchema,
});

const verifyResetOTPSchema = z.object({
  userId: objectIdSchema,
  otp: otpSchema,
});

const resetPasswordSchema = z.object({
  resetToken: nonEmptyString("resetToken", "resetToken مطلوب"),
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