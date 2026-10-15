const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const crypto = require("crypto");
const User = require("../../models/global/User");
const Otp = require("../../models/global/Otp");
const {
  sendOTP,
  sendPasswordResetOTP,
  OtpError,
  OTP_TYPES,
} = require("../../utils/nodemailer");
const { logActivity } = require("../../middleware/activityLogger");
const { resolveAcademicRefs } = require("./academicStructure");
const { ACADEMIC_POPULATE } = require("../../utils/academicRefs");
const { OBJECT_ID_REGEX } = require("../../validators/zodMessages");

if (!process.env.JWT_SECRET) {
  throw new Error("JWT_SECRET غير موجود في environment variables");
}

const ROLES = User.schema.path("role").enumValues;
const ADMIN_LIKE_ROLES = ["admin", "supervisor"];
const PROFILE_FIELDS = [
  "fullName",
  "phoneNumber",
  "NID",
  "scientificDegree",
  "password",
];
const MAX_OTP_ATTEMPTS = 5;
const DUMMY_HASH = bcrypt.hashSync("dummy-password", 10);

const INVALID_CREDENTIALS = "البريد الإلكتروني أو كلمة المرور غير صحيحة";
const OTP_SEND_FAILED = "فشل إرسال رمز التحقق";
const OTP_INVALID = "رمز التحقق غير صحيح";
const USER_NOT_FOUND = "الحساب غير موجود";
const FULLNAME_REQUIRED = "الاسم الكامل مطلوب للأدمن ورئيس اللجنة";
const FIELD_LABELS = {
  email: "البريد الإلكتروني",
  NID: "الرقم القومي",
  phoneNumber: "رقم الهاتف",
};

/* ------------------------------ Infrastructure ----------------------------- */

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const toHttpError = (err) => {
  if (err instanceof HttpError) return err;
  if (err.code === 11000) {
    const field = Object.keys(err.keyValue || {})[0];
    const label = FIELD_LABELS[field];
    return new HttpError(
      400,
      label ? `${label} مسجل بالفعل` : `القيمة مسجلة بالفعل (${field})`,
    );
  }
  if (err.name === "ValidationError") {
    return new HttpError(
      400,
      Object.values(err.errors)
        .map((e) => e.message)
        .join("، "),
    );
  }
  if (err.name === "CastError") {
    console.error("CastError:", {
      model: err.model?.modelName,
      path: err.path,
      kind: err.kind,
      value: err.value,
      stack: err.stack?.split("\n").slice(0, 6).join("\n"),
    });
    return new HttpError(
      400,
      `قيمة الحقل (${err.path}) غير صالحة، المطلوب نوع (${err.kind})`,
    );
  }
  return err;
};

const handle = (fn) => async (req, res, next) => {
  try {
    await fn(req, res, next);
  } catch (err) {
    const error = toHttpError(err);
    if (!(error instanceof HttpError)) console.error(err);
    next(error);
  }
};

/* --------------------------------- Helpers --------------------------------- */

const isSameId = (a, b) => String(a) === String(b);
const refId = (value) => value?._id ?? value;

const academicRef = (value) => {
  const id = refId(value);
  if (!id || !OBJECT_ID_REGEX.test(String(id))) return null;
  return { _id: id, title: value.title ?? null };
};

const sanitizeUser = (user) => ({
  id: user._id,
  email: user.email,
  fullName: user.fullName,
  phoneNumber: user.phoneNumber,
  role: user.role,
  NID: user.NID,
  scientificDegree: user.scientificDegree ?? null,
  university: academicRef(user.university),
  college: academicRef(user.college),
  department: academicRef(user.department),
  isActive: user.isActive,
  isVerified: user.isVerified,
});

const generateToken = (user) =>
  jwt.sign(
    {
      id: user._id,
      role: user.role,
      email: user.email,
      fullName: user.fullName,
      phoneNumber: user.phoneNumber,
      scientificDegree: user.scientificDegree,
      university: refId(user.university),
      college: refId(user.college),
      department: refId(user.department),
      isActive: user.isActive,
      isVerified: user.isVerified,
    },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || "7d" },
  );

const pickProfile = (source) =>
  Object.fromEntries(
    PROFILE_FIELDS.filter((key) => source[key] !== undefined).map((key) => [
      key,
      source[key],
    ]),
  );

const resolveAcademic = async (refs) => {
  const academic = await resolveAcademicRefs(refs);
  if (academic.error) {
    throw new HttpError(academic.error.status, academic.error.message);
  }
  return academic;
};

const assertObjectId = (id) => {
  if (!OBJECT_ID_REGEX.test(String(id))) {
    throw new HttpError(400, "معرّف المستخدم غير صالح");
  }
};

const findUser = async (id) => {
  assertObjectId(id);
  const user = await User.findById(id);
  if (!user) throw new HttpError(404, USER_NOT_FOUND);
  return user;
};

const populateAcademic = async (users) => {
  try {
    return await User.populate(users, ACADEMIC_POPULATE);
  } catch {
    return Promise.all(
      users.map((user) =>
        User.populate(user, ACADEMIC_POPULATE).catch(() => user),
      ),
    );
  }
};

const createUserWithRole = async (role, payload) => {
  const { university, college, department } = payload;
  const academic = await resolveAcademic({ university, college, department });

  const user = await User.create({
    email: payload.email,
    ...pickProfile(payload),
    university: academic.university?._id ?? university,
    college: academic.college?._id ?? college,
    department: academic.department?._id ?? department,
    role,
    isVerified: true,
    isActive: true,
  });
  await user.populate(ACADEMIC_POPULATE);
  return user;
};

const hasCompletedRegistration = (user) =>
  Boolean(user && (user.fullName || user.role !== "applicant"));

const assertCanManage = (requester, target) => {
  if (
    requester.role === "supervisor" &&
    !isSameId(requester._id, target._id) &&
    ADMIN_LIKE_ROLES.includes(target.role)
  ) {
    throw new HttpError(
      403,
      "رئيس اللجنة ليس له صلاحية التحكم في حسابات الأدمن أو رئيس اللجنة",
    );
  }
};

// الاسم الكامل إجباري للأدمن ورئيس اللجنة (بيتفحص على الدور والاسم النهائيين)
const assertFullNameForRole = (role, fullName) => {
  if (ADMIN_LIKE_ROLES.includes(role) && !String(fullName ?? "").trim()) {
    throw new HttpError(400, FULLNAME_REQUIRED);
  }
};

// أخطاء الـ cooldown وفشل الإرسال بتوصل بنفس رسالتها وحالتها، وأي خطأ غير متوقع بيتحول لـ 503
const sendOtp = async (sender, user) => {
  try {
    await sender(user.email, user._id);
  } catch (err) {
    if (err instanceof OtpError) throw new HttpError(err.status, err.message);
    console.error(OTP_SEND_FAILED, err.message);
    throw new HttpError(503, OTP_SEND_FAILED);
  }
};

const clearOtps = (userId, type) =>
  Otp.deleteMany({ userId, type }).catch((err) =>
    console.error("clearOtps:", err.message),
  );

const findValidOtp = async (userId, otp, type) => {
  const record = await Otp.findOne({ userId, type, consumed: false }).sort({
    createdAt: -1,
  });
  if (!record) throw new HttpError(400, OTP_INVALID);
  if (Date.now() > record.expiresAt.getTime()) {
    throw new HttpError(400, "انتهت صلاحية رمز التحقق، اطلب رمزًا جديدًا");
  }
  if (record.attempts >= MAX_OTP_ATTEMPTS) {
    throw new HttpError(
      400,
      "تجاوزت عدد المحاولات المسموح بها، اطلب رمزًا جديدًا",
    );
  }
  if (record.otp !== otp) {
    await Otp.updateOne({ _id: record._id }, { $inc: { attempts: 1 } });
    throw new HttpError(400, OTP_INVALID);
  }
  return record;
};

/* ------------------------------ Registration ------------------------------- */

const FirstRegister = handle(async (req, res) => {
  let user = await User.findOne({ email: req.body.email });
  if (hasCompletedRegistration(user)) {
    throw new HttpError(400, "البريد الإلكتروني مستخدم بالفعل");
  }

  const isNewUser = !user;
  if (isNewUser) {
    user = await User.create({
      email: req.body.email,
      password: `Temp-${crypto.randomBytes(8).toString("hex")}`,
      isVerified: false,
      isActive: true,
    });
  }

  try {
    await sendOtp(sendOTP, user);
  } catch (err) {
    if (isNewUser) await User.deleteOne({ _id: user._id }).catch(() => {});
    throw err;
  }

  return res.status(201).json({
    success: true,
    message: "تم إرسال رمز التحقق إلى بريدك الإلكتروني.",
    userId: user._id,
    email: user.email,
  });
});

const verifyEmail = handle(async (req, res) => {
  const { userId, otp } = req.body;
  await findValidOtp(userId, otp, OTP_TYPES.EMAIL_VERIFICATION);

  const user = await User.findByIdAndUpdate(
    userId,
    { isVerified: true },
    { returnDocument: "after" },
  );
  if (!user) throw new HttpError(404, USER_NOT_FOUND);

  clearOtps(userId, OTP_TYPES.EMAIL_VERIFICATION);
  logActivity(req, { user, action: "register_verify" });

  return res.status(200).json({
    success: true,
    message: "تم التحقق من الحساب بنجاح، أكمل بياناتك",
    token: generateToken(user),
    userId: user._id,
    email: user.email,
  });
});

const SecondRegister = handle(async (req, res) => {
  const { userId, university, college, department } = req.body;

  const user = await findUser(userId);
  if (!user.isVerified) {
    throw new HttpError(400, "يجب تأكيد البريد الإلكتروني أولاً");
  }
  if (hasCompletedRegistration(user)) {
    throw new HttpError(409, "اكتمل التسجيل لهذا الحساب بالفعل");
  }

  const academic = await resolveAcademic({ university, college, department });

  Object.assign(user, pickProfile(req.body), {
    university: academic.university._id,
    college: academic.college._id,
    department: academic.department._id,
  });
  await user.save();
  await user.populate(ACADEMIC_POPULATE);

  return res.status(200).json({
    success: true,
    message: "تم إكمال التسجيل بنجاح",
    token: generateToken(user),
    user: sanitizeUser(user),
  });
});

const resendOTP = handle(async (req, res) => {
  const user = await findUser(req.body.userId);
  if (hasCompletedRegistration(user)) {
    throw new HttpError(400, "الحساب مكتمل بالفعل");
  }

  await sendOtp(sendOTP, user);

  return res.status(200).json({
    success: true,
    message: "تم إعادة إرسال رمز التحقق بنجاح",
  });
});

/* ------------------------------ Login / Logout ----------------------------- */

const login = handle(async (req, res) => {
  const { email, password } = req.body;

  const user = await User.findOne({ email });
  const passwordOk = await bcrypt.compare(
    password,
    user?.password ?? DUMMY_HASH,
  );
  if (!user || !passwordOk) throw new HttpError(401, INVALID_CREDENTIALS);

  if (!user.isActive) {
    throw new HttpError(403, "الحساب غير نشط، الرجاء التواصل مع رئيس اللجنة");
  }
  if (!user.isVerified) {
    return res.status(403).json({
      success: false,
      message: "يجب تأكيد البريد الإلكتروني أولاً",
      userId: user._id,
      email: user.email,
    });
  }

  await user.populate(ACADEMIC_POPULATE);
  logActivity(req, { user, action: "login", details: { email: user.email } });

  return res.json({
    success: true,
    message: "تم تسجيل الدخول بنجاح",
    token: generateToken(user),
    user: sanitizeUser(user),
  });
});

const logout = handle(async (req, res) => {
  logActivity(req, {
    user: req.user,
    action: "logout",
    details: { email: req.user?.email },
  });
  return res
    .status(200)
    .json({ success: true, message: "تم تسجيل الخروج بنجاح" });
});

/* ----------------------------- User management ----------------------------- */

const updateUser = handle(async (req, res) => {
  const user = await findUser(req.params.id);

  const isSelf = isSameId(req.user._id, user._id);
  const isPrivileged = ADMIN_LIKE_ROLES.includes(req.user.role);
  if (!isSelf && !isPrivileged) {
    throw new HttpError(403, "غير مصرح لك بتعديل بيانات هذا المستخدم");
  }
  assertCanManage(req.user, user);

  const { role, isActive, isVerified, university, college, department } =
    req.body;

  if (role && req.user.role !== "admin") {
    throw new HttpError(403, "فقط الأدمن يستطيع تغيير الدور");
  }
  if ((isActive !== undefined || isVerified !== undefined) && !isPrivileged) {
    throw new HttpError(403, "غير مصرح لك بتعديل حالة الحساب");
  }
  if (isSelf && (isActive === false || (role && role !== user.role))) {
    throw new HttpError(400, "لا يمكنك تعطيل حسابك أو تغيير دورك بنفسك");
  }

  if (university || college || department) {
    const academic = await resolveAcademic({
      university,
      college,
      department,
      currentUniversity: user.university,
      currentCollege: user.college,
    });
    if (academic.university) user.university = academic.university._id;
    if (academic.college) user.college = academic.college._id;
    if (academic.department) user.department = academic.department._id;
  }

  Object.assign(user, pickProfile(req.body));
  if (role) user.role = role;
  if (isActive !== undefined) user.isActive = isActive;
  if (isVerified !== undefined) user.isVerified = isVerified;

  assertFullNameForRole(user.role, user.fullName);

  await user.save();
  await user.populate(ACADEMIC_POPULATE);

  return res.status(200).json({
    success: true,
    message: "تم تحديث البيانات بنجاح",
    ...(isSelf && { token: generateToken(user) }),
    user: sanitizeUser(user),
  });
});

const createUserHandler = (role, successMessage) =>
  handle(async (req, res) => {
    const user = await createUserWithRole(role, req.body);
    return res.status(201).json({
      success: true,
      message: successMessage,
      user: sanitizeUser(user),
    });
  });

const createApplicant = createUserHandler("applicant", "تم إنشاء الحساب بنجاح");
const createAdmin = createUserHandler("admin", "تم إنشاء حساب الأدمن بنجاح");
const createSupervisor = createUserHandler(
  "supervisor",
  "تم إنشاء حساب رئيس اللجنة بنجاح",
);
const createJudgment = createUserHandler("judge", "تم إنشاء حساب الحُكم بنجاح");

const deleteUser = handle(async (req, res) => {
  const target = await findUser(req.params.id);

  if (isSameId(req.user._id, target._id)) {
    throw new HttpError(400, "لا يمكنك حذف حسابك الشخصي");
  }
  assertCanManage(req.user, target);

  await User.deleteOne({ _id: target._id });

  logActivity(req, {
    user: req.user,
    action: "delete_user",
    details: { targetUserId: String(target._id) },
  });

  return res.json({ success: true, message: "تم حذف المستخدم بنجاح" });
});

/* ------------------------------ Password reset ----------------------------- */

const sendForgotPasswordOTP = handle(async (req, res) => {
  const user = await User.findOne({ email: req.body.email });
  if (!user) throw new HttpError(404, "البريد الإلكتروني غير مسجل");

  await sendOtp(sendPasswordResetOTP, user);

  return res.status(200).json({
    success: true,
    message: "تم إرسال رمز التحقق إلى بريدك الإلكتروني",
    userId: user._id,
  });
});

const verifyResetOTP = handle(async (req, res) => {
  const { userId, otp } = req.body;
  const record = await findValidOtp(userId, otp, OTP_TYPES.PASSWORD_RESET);
  const user = await findUser(userId);

  await Otp.updateOne({ _id: record._id }, { consumed: true });
  logActivity(req, { user, action: "password_reset_verify" });

  const resetToken = jwt.sign(
    { id: user._id, otpRecordId: record._id, tokenType: "password_reset" },
    process.env.JWT_SECRET,
    { expiresIn: "10m" },
  );

  return res.status(200).json({
    success: true,
    message: "تم التحقق من الرمز، أدخل كلمة المرور الجديدة",
    resetToken,
    userId: user._id,
  });
});

const resetpassword = handle(async (req, res) => {
  const { resetToken, newpassword } = req.body;

  let decoded;
  try {
    decoded = jwt.verify(resetToken, process.env.JWT_SECRET, {
      algorithms: ["HS256"],
    });
  } catch {
    throw new HttpError(400, "انتهت صلاحية التحقق، أعد الخطوات من الأول");
  }
  if (
    decoded.tokenType !== "password_reset" ||
    !decoded.id ||
    !decoded.otpRecordId
  ) {
    throw new HttpError(400, "رمز التحقق غير صالح");
  }

  const record = await Otp.findOneAndDelete({
    _id: decoded.otpRecordId,
    userId: decoded.id,
    type: OTP_TYPES.PASSWORD_RESET,
  });
  if (!record) {
    throw new HttpError(
      400,
      "تم استخدام هذا الرمز من قبل، أعد الخطوات من الأول",
    );
  }

  const user = await findUser(decoded.id);
  user.password = newpassword;
  await user.save();

  clearOtps(user._id, OTP_TYPES.PASSWORD_RESET);
  logActivity(req, { user, action: "password_reset" });

  return res
    .status(200)
    .json({ success: true, message: "تم تغيير كلمة المرور بنجاح" });
});

/* --------------------------------- Queries --------------------------------- */

const getAllUsers = handle(async (req, res) => {
  const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 100);

  const role = req.query.role ? String(req.query.role).trim() : null;
  if (role && !ROLES.includes(role)) {
    throw new HttpError(
      400,
      `الدور غير صالح (القيمة المُرسلة: "${role.slice(0, 40)}")، القيم المسموحة: ${ROLES.join("، ")}`,
    );
  }
  const filter = role ? { role } : {};

  const [total, found] = await Promise.all([
    User.countDocuments(filter),
    User.find(filter)
      .select("-password")
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
  ]);
  const users = await populateAcademic(found);

  return res.json({
    success: true,
    total,
    page,
    pages: Math.ceil(total / limit) || 1,
    users: users.map(sanitizeUser),
  });
});

const getUserById = handle(async (req, res) => {
  const { id } = req.params;
  assertObjectId(id);

  const found = await User.findById(id).select("-password").lean();
  if (!found) throw new HttpError(404, USER_NOT_FOUND);

  const [user] = await populateAcademic([found]);

  return res.json({ success: true, user: sanitizeUser(user) });
});

const countBy = (rows, key) => rows.find((row) => row._id === key)?.count ?? 0;

const stats = handle(async (_req, res) => {
  const [{ byRole, byStatus }] = await User.aggregate([
    {
      $facet: {
        byRole: [{ $group: { _id: "$role", count: { $sum: 1 } } }],
        byStatus: [{ $group: { _id: "$isActive", count: { $sum: 1 } } }],
      },
    },
  ]);

  return res.status(200).json({
    success: true,
    data: {
      totalUsers: byRole.reduce((sum, row) => sum + row.count, 0),
      usersByRole: {
        applicants: countBy(byRole, "applicant"),
        judges: countBy(byRole, "judge"),
        admins: countBy(byRole, "admin"),
        supervisors: countBy(byRole, "supervisor"),
      },
      usersByStatus: {
        active: countBy(byStatus, true),
        inactive: countBy(byStatus, false),
      },
    },
  });
});

module.exports = {
  FirstRegister,
  SecondRegister,
  verifyEmail,
  resendOTP,
  login,
  logout,
  updateUser,
  createApplicant,
  createAdmin,
  createJudgment,
  createSupervisor,
  deleteUser,
  sendForgotPasswordOTP,
  verifyResetOTP,
  resetpassword,
  getAllUsers,
  getUserById,
  stats,
};