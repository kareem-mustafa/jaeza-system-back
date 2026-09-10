const express = require("express");
const auth = require("../../middleware/auth");
const { allowRoles } = require("../../middleware/roles");
const validate = require("../../middleware/validate");
const {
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
} = require("../../validators/authValidators");
const {
  generalLimiter,
  authLimiter,
  otpLimiter,
  writeLimiter,
} = require("../../middleware/rateLimiter");
const {
  FirstRegister,
  verifyEmail,
  SecondRegister,
  resendOTP,
  login,
  logout,
  sendForgotPasswordOTP,
  verifyResetOTP,
  resetpassword,
  updateUser,
  createApplicant,
  createAdmin,
  createJudgment,
  createSupervisor,
  deleteUser,
  getAllUsers,
  getUserById,
} = require("../../controller/global/auth");

const router = express.Router();
// عام على كل الراوتس
router.use(generalLimiter);

// ---------- عام (من غير توكن) ----------
router.post(
  "/register/first",
  authLimiter,
  validate(firstRegisterSchema),
  FirstRegister,
);
router.post(
  "/register/verify",
  otpLimiter,
  validate(verifyEmailSchema),
  verifyEmail,
);
router.post(
  "/register/complete",
  authLimiter,
  validate(secondRegisterSchema),
  SecondRegister,
);
router.post(
  "/register/resend",
  otpLimiter,
  validate(resendOTPSchema),
  resendOTP,
);
router.post("/login", authLimiter, validate(loginSchema), login);
router.post("/logout", auth, logout);
router.post(
  "/password/forgot",
  otpLimiter,
  validate(sendForgotPasswordOTPSchema),
  sendForgotPasswordOTP,
);
router.post(
  "/password/reset/verify",
  otpLimiter,
  validate(verifyResetOTPSchema),
  verifyResetOTP,
);
router.post(
  "/password/reset",
  authLimiter,
  validate(resetPasswordSchema),
  resetpassword,
);

// ---------- قراءة (محمي + pagination) ----------
router.get("/users", auth, allowRoles("admin"), getAllUsers);
router.get("/users/:id", auth, getUserById);

// ---------- كتابة / أدمن فقط ----------
router.put(
  "/users/:id",
  auth,
  writeLimiter,
  validate(updateUserSchema),
  updateUser,
);
router.post(
  "/admin/applicants",
  auth,
  allowRoles("admin"),
  writeLimiter,
  validate(createApplicantSchema),
  createApplicant,
);
router.post(
  "/admin/supervisors",
  auth,
  allowRoles("admin"),
  writeLimiter,
  validate(createSupervisorSchema),
  createSupervisor,
);
router.post(
  "/admin/admins",
  auth,
  allowRoles("admin"),
  writeLimiter,
  validate(createAdminSchema),
  createAdmin,
);
router.post(
  "/admin/judgments",
  auth,
  allowRoles("admin"),
  writeLimiter,
  validate(createJudgmentSchema),
  createJudgment,
);
router.delete(
  "/users/:id",
  auth,
  allowRoles("admin"),
  writeLimiter,
  deleteUser,
);

module.exports = router;
