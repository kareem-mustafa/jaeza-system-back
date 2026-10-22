const { z } = require("zod");
const {
  nonEmptyString,
  boolField,
  enumOf,
  objectIdField,
  digitsError,
} = require("./zodMessages");
const { SCIENTIFIC_DEGREES } = require("../utils/academicDegrees");
const { PASSWORD_MIN, PASSWORD_MAX_BYTES } = require("../utils/passwordPolicy");
const { PATTERNS } = require("../config/formRules");

const ROLES = ["applicant", "judge", "admin", "supervisor"];

const emailSchema = nonEmptyString("البريد الإلكتروني")
  .toLowerCase()
  .email({
    error: "صيغة البريد الإلكتروني غير صحيحة (مثال: name@svu.edu.eg)",
    abort: true,
  })
  .regex(
    new RegExp(PATTERNS.universityEmail.source, "i"),
    "يجب استخدام البريد الجامعي الذي ينتهي بـ svu.edu.eg أو svnu.edu.eg",
  );

// من غير trim: المسافات ممكن تكون جزء من كلمة المرور
const passwordField = (label = "كلمة المرور") =>
  nonEmptyString(label, { feminine: true, trim: false })
    .min(PASSWORD_MIN, {
      error: `${label} قصيرة جداً، يجب ألا تقل عن ${PASSWORD_MIN} أحرف`,
      abort: true,
    })
    .refine(
      (value) => value.trim().length > 0,
      `${label} لا يمكن أن تتكوّن من مسافات فقط`,
    )
    .refine(
      (value) => Buffer.byteLength(value, "utf8") <= PASSWORD_MAX_BYTES,
      `${label} طويلة جداً، يجب ألا تزيد عن ${PASSWORD_MAX_BYTES} بايت (الحرف العربي يساوي بايتين)`,
    );

// في تسجيل الدخول بنتأكد إنها مش فاضية وبحد أقصى للطول، ومن غير trim عشان تطابق اللي اتسجل
const loginPasswordSchema = nonEmptyString("كلمة المرور", {
  feminine: true,
  trim: false,
  max: PASSWORD_MAX_BYTES,
});

const phoneSchema = nonEmptyString("رقم الهاتف").regex(
  new RegExp(PATTERNS.phone.source),
  {
    error: digitsError(
      "رقم الهاتف",
      11,
      "رقم الهاتف غير صالح، يجب أن يبدأ بـ 010 أو 011 أو 012 أو 015 (مثال: 01012345678)",
    ),
  },
);

const nidSchema = nonEmptyString("الرقم القومي").regex(
  new RegExp(PATTERNS.nid.source),
  {
    error: digitsError("الرقم القومي", 14),
  },
);

const otpSchema = nonEmptyString("رمز التحقق").regex(
  new RegExp(PATTERNS.otp.source),
  {
    error: digitsError("رمز التحقق", 6),
  },
);

const userIdSchema = objectIdField("معرّف المستخدم");
const universityIdSchema = objectIdField("معرّف الجامعة");
const collegeIdSchema = objectIdField("معرّف الكلية");
const departmentIdSchema = objectIdField("معرّف القسم");

const scientificDegreeSchema = enumOf(SCIENTIFIC_DEGREES, "الدرجة العلمية", true);

const fullNameSchema = nonEmptyString("الاسم الكامل", { max: 150 });

// بيانات الملف الشخصي الكاملة (التسجيل وإنشاء المتقدم/المحكّم)
const requiredProfile = {
  fullName: fullNameSchema,
  password: passwordField(),
  phoneNumber: phoneSchema,
  NID: nidSchema,
  scientificDegree: scientificDegreeSchema.optional(),
  university: universityIdSchema,
  college: collegeIdSchema,
  department: departmentIdSchema,
};

// نفس الحقول لكن اختيارية (التعديل، وإنشاء الأدمن/رئيس اللجنة). لو اتبعتت لازم تكون صحيحة.
const optionalProfile = {
  fullName: fullNameSchema.optional(),
  phoneNumber: phoneSchema.optional(),
  NID: nidSchema.optional(),
  scientificDegree: scientificDegreeSchema.optional(),
  university: universityIdSchema.optional(),
  college: collegeIdSchema.optional(),
  department: departmentIdSchema.optional(),
};

const firstRegisterSchema = z.object({ email: emailSchema });

const verifyEmailSchema = z.object({ userId: userIdSchema, otp: otpSchema });

const secondRegisterSchema = z.object({ userId: userIdSchema, ...requiredProfile });

const resendOTPSchema = z.object({ userId: userIdSchema });

const loginSchema = z.object({ email: emailSchema, password: loginPasswordSchema });

const createApplicantSchema = z.object({ email: emailSchema, ...requiredProfile });

const createJudgmentSchema = createApplicantSchema;

// الأدمن/رئيس اللجنة: الاسم الكامل إجباري، وباقي البيانات الشخصية والأكاديمية اختيارية
const createAdminSchema = z.object({
  email: emailSchema,
  password: passwordField(),
  ...optionalProfile,
  fullName: fullNameSchema, // لازم بعد الـ spread عشان يغلب النسخة الاختيارية
});

const createSupervisorSchema = createAdminSchema;

const updateUserSchema = z
  .object({
    ...optionalProfile,
    password: passwordField().optional(),
    role: enumOf(ROLES, "الدور").optional(),
    isActive: boolField("حالة تفعيل الحساب").optional(),
    isVerified: boolField("حالة التحقق من الحساب").optional(),
  })
  .refine((data) => Object.keys(data).length > 0, "لم يتم إرسال أي بيانات للتعديل");

// فلاتر اختيارية لقائمة المستخدمين: ?page= &limit= (القيم غير الصالحة بتتجاهل).
// الـpassthrough بيخلّي ?role= يوصل زي ما هو للكنترولر اللي بيتحقق منه (عشان نرجّع 400 بشكل الرد القديم).
const usersQuerySchema = z
  .object({
    page: nonEmptyString("رقم الصفحة")
      .regex(/^\d+$/, "رقم الصفحة غير صالح")
      .optional()
      .catch(undefined),
    limit: nonEmptyString("عدد العناصر")
      .regex(/^\d+$/, "عدد العناصر غير صالح")
      .optional()
      .catch(undefined),
  })
  .passthrough();

const sendForgotPasswordOTPSchema = z.object({ email: emailSchema });

const verifyResetOTPSchema = z.object({ userId: userIdSchema, otp: otpSchema });

const resetPasswordSchema = z.object({
  resetToken: nonEmptyString("رمز الاستعادة", { max: 2048 }),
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
  usersQuerySchema,
  sendForgotPasswordOTPSchema,
  verifyResetOTPSchema,
  resetPasswordSchema,
};