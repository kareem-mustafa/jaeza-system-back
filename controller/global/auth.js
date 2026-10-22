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
const USER_NOT_FOUND = "الحساب غير موجود";
const DUP_LABELS = {
  email: "البريد الإلكتروني",
  NID: "الرقم القومي",
  phoneNumber: "رقم الهاتف",
};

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

const objectIdError = (id) =>
  OBJECT_ID_REGEX.test(String(id))
    ? null
    : { status: 400, message: "معرّف المستخدم غير صالح" };

const findUser = async (id) => {
  const invalid = objectIdError(id);
  if (invalid) return { error: invalid };

  const user = await User.findById(id);
  if (!user) return { error: { status: 404, message: USER_NOT_FOUND } };
  return { user };
};

const resolveAcademic = async (refs) => {
  const academic = await resolveAcademicRefs(refs);
  if (academic.error) return { error: academic.error };
  return { academic };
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
  const resolved = await resolveAcademic({ university, college, department });
  if (resolved.error) return { error: resolved.error };
  const academic = resolved.academic;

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
  return { user };
};

const hasCompletedRegistration = (user) =>
  Boolean(user && (user.fullName || user.role !== "applicant"));

const canManageError = (requester, target) => {
  if (
    requester.role === "supervisor" &&
    !isSameId(requester._id, target._id) &&
    ADMIN_LIKE_ROLES.includes(target.role)
  ) {
    return {
      status: 403,
      message: "رئيس اللجنة ليس له صلاحية التحكم في حسابات الأدمن أو رئيس اللجنة",
    };
  }
  return null;
};

// الاسم الكامل إجباري للأدمن ورئيس اللجنة (بيتفحص على الدور والاسم النهائيين)
const fullNameError = (role, fullName) => {
  if (ADMIN_LIKE_ROLES.includes(role) && !String(fullName ?? "").trim()) {
    return { status: 400, message: "الاسم الكامل مطلوب للأدمن ورئيس اللجنة" };
  }
  return null;
};

// أخطاء الـ cooldown بترجع بنفس رسالتها وحالتها، وأي فشل تاني بيرجع 503
const sendOtp = async (sender, user) => {
  try {
    await sender(user.email, user._id);
    return null;
  } catch (err) {
    if (err instanceof OtpError) {
      return { status: err.status, message: err.message };
    }
    console.error("auth sendOtp:", err.message);
    return { status: 503, message: "فشل إرسال رمز التحقق" };
  }
};

const clearOtps = (userId, type) =>
  Otp.deleteMany({ userId, type }).catch((err) =>
    console.error("auth clearOtps:", err.message),
  );

const findValidOtp = async (userId, otp, type) => {
  const record = await Otp.findOne({ userId, type, consumed: false })
    .sort({ createdAt: -1 })
    .lean();
  if (!record) return { error: { status: 400, message: "رمز التحقق غير صحيح" } };
  if (Date.now() > record.expiresAt.getTime()) {
    return {
      error: {
        status: 400,
        message: "انتهت صلاحية رمز التحقق، اطلب رمزًا جديدًا",
      },
    };
  }
  if (record.attempts >= MAX_OTP_ATTEMPTS) {
    return {
      error: {
        status: 400,
        message: "تجاوزت عدد المحاولات المسموح بها، اطلب رمزًا جديدًا",
      },
    };
  }
  if (record.otp !== otp) {
    await Otp.updateOne({ _id: record._id }, { $inc: { attempts: 1 } });
    return { error: { status: 400, message: "رمز التحقق غير صحيح" } };
  }
  return { record };
};

const FirstRegister = async (req, res) => {
  try {
    let user = await User.findOne({ email: req.body.email });
    if (hasCompletedRegistration(user)) {
      return res
        .status(400)
        .json({ success: false, message: "البريد الإلكتروني مستخدم بالفعل" });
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

    const otpError = await sendOtp(sendOTP, user);
    if (otpError) {
      if (isNewUser) await User.deleteOne({ _id: user._id }).catch(() => {});
      return res
        .status(otpError.status)
        .json({ success: false, message: otpError.message });
    }

    return res.status(201).json({
      success: true,
      message: "تم إرسال رمز التحقق إلى بريدك الإلكتروني.",
      userId: user._id,
      email: user.email,
    });
  } catch (error) {
    if (error?.code === 11000) {
      const field = Object.keys(error.keyValue || {})[0];
      const label = DUP_LABELS[field];
      return res.status(400).json({
        success: false,
        message: label ? `${label} مسجل بالفعل` : `القيمة مسجلة بالفعل (${field})`,
      });
    }
    if (error?.name === "ValidationError") {
      return res.status(400).json({
        success: false,
        message: Object.values(error.errors || {})
          .map((e) => e.message)
          .join("، "),
      });
    }
    console.error("auth FirstRegister:", error?.message);
    return res
      .status(500)
      .json({ success: false, message: "حدث خطأ في الخادم" });
  }
};

const verifyEmail = async (req, res) => {
  try {
    const { userId, otp } = req.body;
    const valid = await findValidOtp(userId, otp, OTP_TYPES.EMAIL_VERIFICATION);
    if (valid.error) {
      return res
        .status(valid.error.status)
        .json({ success: false, message: valid.error.message });
    }

    const user = await User.findByIdAndUpdate(
      userId,
      { isVerified: true },
      { returnDocument: "after" },
    );
    if (!user) {
      return res.status(404).json({ success: false, message: USER_NOT_FOUND });
    }

    clearOtps(userId, OTP_TYPES.EMAIL_VERIFICATION);
    logActivity(req, { user, action: "register_verify" });

    return res.status(200).json({
      success: true,
      message: "تم التحقق من الحساب بنجاح، أكمل بياناتك",
      token: generateToken(user),
      userId: user._id,
      email: user.email,
    });
  } catch (error) {
    console.error("auth verifyEmail:", error?.message);
    return res
      .status(500)
      .json({ success: false, message: "حدث خطأ في الخادم" });
  }
};

const SecondRegister = async (req, res) => {
  try {
    const { userId, university, college, department } = req.body;

    // المستخدم والمراجع الأكاديمية مستقلين فبيتجابوا مع بعض، والفحوصات بنفس الترتيب
    const [found, resolved] = await Promise.all([
      findUser(userId),
      resolveAcademic({ university, college, department }),
    ]);
    if (found.error) {
      return res
        .status(found.error.status)
        .json({ success: false, message: found.error.message });
    }
    const user = found.user;

    if (!user.isVerified) {
      return res
        .status(400)
        .json({ success: false, message: "يجب تأكيد البريد الإلكتروني أولاً" });
    }
    if (hasCompletedRegistration(user)) {
      return res
        .status(409)
        .json({ success: false, message: "اكتمل التسجيل لهذا الحساب بالفعل" });
    }
    if (resolved.error) {
      return res
        .status(resolved.error.status)
        .json({ success: false, message: resolved.error.message });
    }
    const academic = resolved.academic;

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
  } catch (error) {
    if (error?.code === 11000) {
      const field = Object.keys(error.keyValue || {})[0];
      const label = DUP_LABELS[field];
      return res.status(400).json({
        success: false,
        message: label ? `${label} مسجل بالفعل` : `القيمة مسجلة بالفعل (${field})`,
      });
    }
    if (error?.name === "ValidationError") {
      return res.status(400).json({
        success: false,
        message: Object.values(error.errors || {})
          .map((e) => e.message)
          .join("، "),
      });
    }
    console.error("auth SecondRegister:", error?.message);
    return res
      .status(500)
      .json({ success: false, message: "حدث خطأ في الخادم" });
  }
};

const resendOTP = async (req, res) => {
  try {
    const found = await findUser(req.body.userId);
    if (found.error) {
      return res
        .status(found.error.status)
        .json({ success: false, message: found.error.message });
    }
    const user = found.user;

    if (hasCompletedRegistration(user)) {
      return res
        .status(400)
        .json({ success: false, message: "الحساب مكتمل بالفعل" });
    }

    const otpError = await sendOtp(sendOTP, user);
    if (otpError) {
      return res
        .status(otpError.status)
        .json({ success: false, message: otpError.message });
    }

    return res.status(200).json({
      success: true,
      message: "تم إعادة إرسال رمز التحقق بنجاح",
    });
  } catch (error) {
    console.error("auth resendOTP:", error?.message);
    return res
      .status(500)
      .json({ success: false, message: "حدث خطأ في الخادم" });
  }
};

const login = async (req, res) => {
  try {
    const { email, password } = req.body;

    const user = await User.findOne({ email });
    const passwordOk = await bcrypt.compare(
      password,
      user?.password ?? DUMMY_HASH,
    );
    if (!user || !passwordOk) {
      return res.status(401).json({
        success: false,
        message: "البريد الإلكتروني أو كلمة المرور غير صحيحة",
      });
    }

    if (!user.isActive) {
      return res.status(403).json({
        success: false,
        message: "الحساب غير نشط، الرجاء التواصل مع رئيس اللجنة",
      });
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
  } catch (error) {
    console.error("auth login:", error?.message);
    return res
      .status(500)
      .json({ success: false, message: "حدث خطأ في الخادم" });
  }
};

const logout = async (req, res) => {
  try {
    logActivity(req, {
      user: req.user,
      action: "logout",
      details: { email: req.user?.email },
    });
    return res
      .status(200)
      .json({ success: true, message: "تم تسجيل الخروج بنجاح" });
  } catch (error) {
    console.error("auth logout:", error?.message);
    return res
      .status(500)
      .json({ success: false, message: "حدث خطأ في الخادم" });
  }
};

const updateUser = async (req, res) => {
  try {
    const found = await findUser(req.params.id);
    if (found.error) {
      return res
        .status(found.error.status)
        .json({ success: false, message: found.error.message });
    }
    const user = found.user;

    const isSelf = isSameId(req.user._id, user._id);
    const isPrivileged = ADMIN_LIKE_ROLES.includes(req.user.role);
    if (!isSelf && !isPrivileged) {
      return res.status(403).json({
        success: false,
        message: "غير مصرح لك بتعديل بيانات هذا المستخدم",
      });
    }
    const manageError = canManageError(req.user, user);
    if (manageError) {
      return res
        .status(manageError.status)
        .json({ success: false, message: manageError.message });
    }

    const { role, isActive, isVerified, university, college, department } =
      req.body;

    if (role && req.user.role !== "admin") {
      return res
        .status(403)
        .json({ success: false, message: "فقط الأدمن يستطيع تغيير الدور" });
    }
    if ((isActive !== undefined || isVerified !== undefined) && !isPrivileged) {
      return res
        .status(403)
        .json({ success: false, message: "غير مصرح لك بتعديل حالة الحساب" });
    }
    if (isSelf && (isActive === false || (role && role !== user.role))) {
      return res.status(400).json({
        success: false,
        message: "لا يمكنك تعطيل حسابك أو تغيير دورك بنفسك",
      });
    }

    if (university || college || department) {
      const resolved = await resolveAcademic({
        university,
        college,
        department,
        currentUniversity: user.university,
        currentCollege: user.college,
      });
      if (resolved.error) {
        return res
          .status(resolved.error.status)
          .json({ success: false, message: resolved.error.message });
      }
      const academic = resolved.academic;
      if (academic.university) user.university = academic.university._id;
      if (academic.college) user.college = academic.college._id;
      if (academic.department) user.department = academic.department._id;
    }

    Object.assign(user, pickProfile(req.body));
    if (role) user.role = role;
    if (isActive !== undefined) user.isActive = isActive;
    if (isVerified !== undefined) user.isVerified = isVerified;

    const nameError = fullNameError(user.role, user.fullName);
    if (nameError) {
      return res
        .status(nameError.status)
        .json({ success: false, message: nameError.message });
    }

    await user.save();
    await user.populate(ACADEMIC_POPULATE);

    return res.status(200).json({
      success: true,
      message: "تم تحديث البيانات بنجاح",
      ...(isSelf && { token: generateToken(user) }),
      user: sanitizeUser(user),
    });
  } catch (error) {
    if (error?.code === 11000) {
      const field = Object.keys(error.keyValue || {})[0];
      const label = DUP_LABELS[field];
      return res.status(400).json({
        success: false,
        message: label ? `${label} مسجل بالفعل` : `القيمة مسجلة بالفعل (${field})`,
      });
    }
    if (error?.name === "ValidationError") {
      return res.status(400).json({
        success: false,
        message: Object.values(error.errors || {})
          .map((e) => e.message)
          .join("، "),
      });
    }
    console.error("auth updateUser:", error?.message);
    return res
      .status(500)
      .json({ success: false, message: "حدث خطأ في الخادم" });
  }
};

const createApplicant = async (req, res) => {
  try {
    const created = await createUserWithRole("applicant", req.body);
    if (created.error) {
      return res
        .status(created.error.status)
        .json({ success: false, message: created.error.message });
    }

    return res.status(201).json({
      success: true,
      message: "تم إنشاء الحساب بنجاح",
      user: sanitizeUser(created.user),
    });
  } catch (error) {
    if (error?.code === 11000) {
      const field = Object.keys(error.keyValue || {})[0];
      const label = DUP_LABELS[field];
      return res.status(400).json({
        success: false,
        message: label ? `${label} مسجل بالفعل` : `القيمة مسجلة بالفعل (${field})`,
      });
    }
    if (error?.name === "ValidationError") {
      return res.status(400).json({
        success: false,
        message: Object.values(error.errors || {})
          .map((e) => e.message)
          .join("، "),
      });
    }
    console.error("auth createApplicant:", error?.message);
    return res
      .status(500)
      .json({ success: false, message: "حدث خطأ في الخادم" });
  }
};

const createAdmin = async (req, res) => {
  try {
    const created = await createUserWithRole("admin", req.body);
    if (created.error) {
      return res
        .status(created.error.status)
        .json({ success: false, message: created.error.message });
    }

    return res.status(201).json({
      success: true,
      message: "تم إنشاء حساب الأدمن بنجاح",
      user: sanitizeUser(created.user),
    });
  } catch (error) {
    if (error?.code === 11000) {
      const field = Object.keys(error.keyValue || {})[0];
      const label = DUP_LABELS[field];
      return res.status(400).json({
        success: false,
        message: label ? `${label} مسجل بالفعل` : `القيمة مسجلة بالفعل (${field})`,
      });
    }
    if (error?.name === "ValidationError") {
      return res.status(400).json({
        success: false,
        message: Object.values(error.errors || {})
          .map((e) => e.message)
          .join("، "),
      });
    }
    console.error("auth createAdmin:", error?.message);
    return res
      .status(500)
      .json({ success: false, message: "حدث خطأ في الخادم" });
  }
};

const createSupervisor = async (req, res) => {
  try {
    const created = await createUserWithRole("supervisor", req.body);
    if (created.error) {
      return res
        .status(created.error.status)
        .json({ success: false, message: created.error.message });
    }

    return res.status(201).json({
      success: true,
      message: "تم إنشاء حساب رئيس اللجنة بنجاح",
      user: sanitizeUser(created.user),
    });
  } catch (error) {
    if (error?.code === 11000) {
      const field = Object.keys(error.keyValue || {})[0];
      const label = DUP_LABELS[field];
      return res.status(400).json({
        success: false,
        message: label ? `${label} مسجل بالفعل` : `القيمة مسجلة بالفعل (${field})`,
      });
    }
    if (error?.name === "ValidationError") {
      return res.status(400).json({
        success: false,
        message: Object.values(error.errors || {})
          .map((e) => e.message)
          .join("، "),
      });
    }
    console.error("auth createSupervisor:", error?.message);
    return res
      .status(500)
      .json({ success: false, message: "حدث خطأ في الخادم" });
  }
};

const createJudgment = async (req, res) => {
  try {
    const created = await createUserWithRole("judge", req.body);
    if (created.error) {
      return res
        .status(created.error.status)
        .json({ success: false, message: created.error.message });
    }

    return res.status(201).json({
      success: true,
      message: "تم إنشاء حساب الحُكم بنجاح",
      user: sanitizeUser(created.user),
    });
  } catch (error) {
    if (error?.code === 11000) {
      const field = Object.keys(error.keyValue || {})[0];
      const label = DUP_LABELS[field];
      return res.status(400).json({
        success: false,
        message: label ? `${label} مسجل بالفعل` : `القيمة مسجلة بالفعل (${field})`,
      });
    }
    if (error?.name === "ValidationError") {
      return res.status(400).json({
        success: false,
        message: Object.values(error.errors || {})
          .map((e) => e.message)
          .join("، "),
      });
    }
    console.error("auth createJudgment:", error?.message);
    return res
      .status(500)
      .json({ success: false, message: "حدث خطأ في الخادم" });
  }
};

const deleteUser = async (req, res) => {
  try {
    const found = await findUser(req.params.id);
    if (found.error) {
      return res
        .status(found.error.status)
        .json({ success: false, message: found.error.message });
    }
    const target = found.user;

    if (isSameId(req.user._id, target._id)) {
      return res
        .status(400)
        .json({ success: false, message: "لا يمكنك حذف حسابك الشخصي" });
    }
    const manageError = canManageError(req.user, target);
    if (manageError) {
      return res
        .status(manageError.status)
        .json({ success: false, message: manageError.message });
    }

    await User.deleteOne({ _id: target._id });

    logActivity(req, {
      user: req.user,
      action: "delete_user",
      details: { targetUserId: String(target._id) },
    });

    return res.json({ success: true, message: "تم حذف المستخدم بنجاح" });
  } catch (error) {
    console.error("auth deleteUser:", error?.message);
    return res
      .status(500)
      .json({ success: false, message: "حدث خطأ في الخادم" });
  }
};

const sendForgotPasswordOTP = async (req, res) => {
  try {
    const user = await User.findOne({ email: req.body.email });
    if (!user) {
      return res
        .status(404)
        .json({ success: false, message: "البريد الإلكتروني غير مسجل" });
    }

    const otpError = await sendOtp(sendPasswordResetOTP, user);
    if (otpError) {
      return res
        .status(otpError.status)
        .json({ success: false, message: otpError.message });
    }

    return res.status(200).json({
      success: true,
      message: "تم إرسال رمز التحقق إلى بريدك الإلكتروني",
      userId: user._id,
    });
  } catch (error) {
    console.error("auth sendForgotPasswordOTP:", error?.message);
    return res
      .status(500)
      .json({ success: false, message: "حدث خطأ في الخادم" });
  }
};

const verifyResetOTP = async (req, res) => {
  try {
    const { userId, otp } = req.body;

    const [valid, found] = await Promise.all([
      findValidOtp(userId, otp, OTP_TYPES.PASSWORD_RESET),
      findUser(userId),
    ]);
    if (valid.error) {
      return res
        .status(valid.error.status)
        .json({ success: false, message: valid.error.message });
    }
    if (found.error) {
      return res
        .status(found.error.status)
        .json({ success: false, message: found.error.message });
    }
    const user = found.user;

    await Otp.updateOne({ _id: valid.record._id }, { consumed: true });
    logActivity(req, { user, action: "password_reset_verify" });

    const resetToken = jwt.sign(
      {
        id: user._id,
        otpRecordId: valid.record._id,
        tokenType: "password_reset",
      },
      process.env.JWT_SECRET,
      { expiresIn: "10m" },
    );

    return res.status(200).json({
      success: true,
      message: "تم التحقق من الرمز، أدخل كلمة المرور الجديدة",
      resetToken,
      userId: user._id,
    });
  } catch (error) {
    console.error("auth verifyResetOTP:", error?.message);
    return res
      .status(500)
      .json({ success: false, message: "حدث خطأ في الخادم" });
  }
};

const resetpassword = async (req, res) => {
  try {
    const { resetToken, newpassword } = req.body;

    let decoded;
    try {
      decoded = jwt.verify(resetToken, process.env.JWT_SECRET, {
        algorithms: ["HS256"],
      });
    } catch {
      return res.status(400).json({
        success: false,
        message: "انتهت صلاحية التحقق، أعد الخطوات من الأول",
      });
    }
    if (
      decoded.tokenType !== "password_reset" ||
      !decoded.id ||
      !decoded.otpRecordId
    ) {
      return res
        .status(400)
        .json({ success: false, message: "رمز التحقق غير صالح" });
    }

    // حذف سجل الـ OTP هو اللي بيخلّي الرمز يتستخدم مرة واحدة
    const [record, found] = await Promise.all([
      Otp.findOneAndDelete({
        _id: decoded.otpRecordId,
        userId: decoded.id,
        type: OTP_TYPES.PASSWORD_RESET,
      }),
      findUser(decoded.id),
    ]);
    if (!record) {
      return res.status(400).json({
        success: false,
        message: "تم استخدام هذا الرمز من قبل، أعد الخطوات من الأول",
      });
    }
    if (found.error) {
      return res
        .status(found.error.status)
        .json({ success: false, message: found.error.message });
    }
    const user = found.user;

    user.password = newpassword;
    await user.save();

    clearOtps(user._id, OTP_TYPES.PASSWORD_RESET);
    logActivity(req, { user, action: "password_reset" });

    return res
      .status(200)
      .json({ success: true, message: "تم تغيير كلمة المرور بنجاح" });
  } catch (error) {
    if (error?.name === "ValidationError") {
      return res.status(400).json({
        success: false,
        message: Object.values(error.errors || {})
          .map((e) => e.message)
          .join("، "),
      });
    }
    console.error("auth resetpassword:", error?.message);
    return res
      .status(500)
      .json({ success: false, message: "حدث خطأ في الخادم" });
  }
};

const getAllUsers = async (req, res) => {
  try {
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 100);
    const role = req.query.role ? String(req.query.role).trim() : null;
    if (role && !ROLES.includes(role)) {
      return res.status(400).json({
        success: false,
        message: `الدور غير صالح (القيمة المُرسلة: "${role.slice(0, 40)}")، القيم المسموحة: ${ROLES.join("، ")}`,
      });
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
  } catch (error) {
    console.error("auth getAllUsers:", error?.message);
    return res
      .status(500)
      .json({ success: false, message: "حدث خطأ في الخادم" });
  }
};

const getUserById = async (req, res) => {
  try {
    const { id } = req.params;
    const invalid = objectIdError(id);
    if (invalid) {
      return res
        .status(invalid.status)
        .json({ success: false, message: invalid.message });
    }

    const found = await User.findById(id).select("-password").lean();
    if (!found) {
      return res.status(404).json({ success: false, message: USER_NOT_FOUND });
    }

    const [user] = await populateAcademic([found]);

    return res.json({ success: true, user: sanitizeUser(user) });
  } catch (error) {
    console.error("auth getUserById:", error?.message);
    return res
      .status(500)
      .json({ success: false, message: "حدث خطأ في الخادم" });
  }
};

const stats = async (req, res) => {
  try {
    const [{ byRole, byStatus }] = await User.aggregate([
      {
        $facet: {
          byRole: [{ $group: { _id: "$role", count: { $sum: 1 } } }],
          byStatus: [{ $group: { _id: "$isActive", count: { $sum: 1 } } }],
        },
      },
    ]);

    const roleCounts = new Map(byRole.map((row) => [row._id, row.count]));
    const statusCounts = new Map(byStatus.map((row) => [row._id, row.count]));

    return res.status(200).json({
      success: true,
      data: {
        totalUsers: byRole.reduce((sum, row) => sum + row.count, 0),
        usersByRole: {
          applicants: roleCounts.get("applicant") ?? 0,
          judges: roleCounts.get("judge") ?? 0,
          admins: roleCounts.get("admin") ?? 0,
          supervisors: roleCounts.get("supervisor") ?? 0,
        },
        usersByStatus: {
          active: statusCounts.get(true) ?? 0,
          inactive: statusCounts.get(false) ?? 0,
        },
      },
    });
  } catch (error) {
    console.error("auth stats:", error?.message);
    return res
      .status(500)
      .json({ success: false, message: "حدث خطأ في الخادم" });
  }
};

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