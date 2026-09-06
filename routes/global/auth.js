const express = require("express");
const auth = require("../../middleware/auth");
const { allowRoles } = require("../../middleware/roles");
const { FirstRegister, verifyEmail, SecondRegister, resendOTP, login, logout, sendForgotPasswordOTP, verifyResetOTP, resetpassword, updateUser, createApplicant, deleteUser, getAllUsers, getUserById, getUsersByDepartment, getUsersByCollege } = require("../../controller/global/auth");

const router = express.Router();

// ---------- عام (من غير توكن) ----------
router.post("/register/first", FirstRegister);
router.post("/register/verify", verifyEmail);
router.post("/register/complete", SecondRegister);
router.post("/register/resend", resendOTP);
router.post("/login", login);
router.post("/logout", auth, logout);
router.post("/password/forgot", sendForgotPasswordOTP);
router.post("/password/reset/verify", verifyResetOTP);
router.post("/password/reset", resetpassword);
router.put("/users/:id", auth, updateUser);

// ---------- قراءة (محمي) ----------
router.get("/users", auth, allowRoles("admin"), getAllUsers);
router.get("/users/department/:department", auth, getUsersByDepartment);
router.get("/users/college/:college", auth, getUsersByCollege);
router.get("/users/:id", auth, getUserById);

// ---------- أدمن فقط ----------
router.post("/admin/applicants", auth, allowRoles("admin"), createApplicant);
router.delete("/users/:id", auth, allowRoles("admin"), deleteUser);

module.exports = router;
