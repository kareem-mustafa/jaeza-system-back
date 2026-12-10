// مسارات مشترك على /api: POST /register/first، POST /register/verify، POST /register/resend، POST /login، POST /password/forgot، POST /password/reset/verify، POST /password/reset، POST /register/complete، وغيرها (18 مسارًا).
const express = require("express");
const auth = require("../../middleware/auth");
const { allowRoles } = require("../../middleware/auth");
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
  usersQuerySchema,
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
  stats,
} = require("../../controller/global/auth");

const router = express.Router();
router.use(generalLimiter);

const staffOnly = [auth, allowRoles("admin", "supervisor")];
const adminOnly = [auth, allowRoles("admin")];

 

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
  "/register/resend",
  otpLimiter,
  validate(resendOTPSchema),
  resendOTP,
);
router.post("/login", authLimiter, validate(loginSchema), login);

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

 

router.post(
  "/register/complete",
  authLimiter,
  auth,
  validate(secondRegisterSchema),
  SecondRegister,
);
router.post("/logout", auth, logout);


router.get("/users/:id", auth, getUserById);
router.put(
  "/users/:id",
  auth,
  writeLimiter,
  validate(updateUserSchema),
  updateUser,
);

 

router.get("/users", staffOnly, validate(usersQuerySchema, "query"), getAllUsers);
router.get("/stats", staffOnly, stats);
router.delete("/users/:id", staffOnly, writeLimiter, deleteUser);

router.post(
  "/admin/applicants",
  staffOnly,
  writeLimiter,
  validate(createApplicantSchema),
  createApplicant,
);
router.post(
  "/admin/judgments",
  staffOnly,
  writeLimiter,
  validate(createJudgmentSchema),
  createJudgment,
);
router.post(
  "/admin/supervisors",
  adminOnly,
  writeLimiter,
  validate(createSupervisorSchema),
  createSupervisor,
);
router.post(
  "/admin/admins",
  adminOnly,
  writeLimiter,
  validate(createAdminSchema),
  createAdmin,
);

module.exports = router;