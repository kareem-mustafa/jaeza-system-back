const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const crypto = require("crypto");
const mongoose = require("mongoose");
const User = require("../../models/global/User");
const Otp = require("../../models/global/Otp");
const { sendOTP, sendPasswordResetOTP } = require("../../utils/nodemailer");
const { logActivity } = require("../../middleware/activityLogger");
const { resolveCollegeDepartment } = require("./collegeDepartment");
const { ACADEMIC_POPULATE } = require("../../utils/academicRefs");

if (!process.env.JWT_SECRET) {
  throw new Error("JWT_SECRET غير موجود في environment variables");
}

/**
 * college/ department بقوا ObjectId بيأشروا على College/ Department.
 * بنرجّعهم في الرد كـ { _id, title } (بعد الـpopulate) عشان الـfrontend
 * يقدر يبعتهم تاني زي ما هم من غير lookup.
 */
const academicRef = (value) => {
  if (!value) return null;
  if (typeof value === "object") {
    return { _id: value._id, title: value.title ?? null };
  }
  return { _id: value, title: null };
};

const sanitizeUser = (user) => ({
  id: user._id,
  email: user.email,
  fullName: user.fullName,
  phoneNumber: user.phoneNumber,
  role: user.role,
  NID: user.NID,
  college: academicRef(user.college),
  department: academicRef(user.department),
  isActive: user.isActive,
  isVerified: user.isVerified,
});

const validationMessage = (err) => {
  if (err.code === 11000) {
    const field = Object.keys(err.keyValue || {})[0];
    return `القيمة مسجلة بالفعل (${field})`;
  }
  if (err.name === "ValidationError") {
    return Object.values(err.errors)
      .map((e) => e.message)
      .join("، ");
  }
  return err.message;
};

const generateToken = (user) =>
  jwt.sign(
    {
      id: user._id,
      role: user.role,
      email: user.email,
      fullName: user.fullName,
      phoneNumber: user.phoneNumber,
      college: user.college,
      department: user.department,
      isActive: user.isActive,
      isVerified: user.isVerified,
    },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || "7d" },
  );

const createUserWithRole = async (role, payload) => {
  try {
    const { college, department, ...rest } = payload;

    const academic = await resolveCollegeDepartment({ college, department });
    if (academic.error) return { error: academic.error };

    const user = await User.create({
      ...rest,
      college: academic.college?._id ?? college ?? undefined,
      department: academic.department?._id ?? department ?? undefined,
      role,
      isVerified: true,
      isActive: true,
    });
    await user.populate(ACADEMIC_POPULATE);
    return { user };
  } catch (err) {
    return { error: { status: 400, message: validationMessage(err) } };
  }
};

const ADMIN_LIKE_ROLES = ["admin", "supervisor"];

const forbiddenSupervisorTarget = (requester, targetUser) => {
  if (requester.role !== "supervisor") return null;
  if (String(requester.id) === String(targetUser._id)) return null;
  if (!ADMIN_LIKE_ROLES.includes(targetUser.role)) return null;
  return {
    status: 403,
    message: "المشرف ليس له صلاحية التحكم في حسابات الأدمن أو المشرف",
  };
};

/* ------------------------------ FirstRegister ------------------------------ */
const FirstRegister = async (req, res) => {
  try {
    const { email } = req.body;

    let user = await User.findOne({ email });

    if (user && user.isVerified) {
      return res
        .status(400)
        .json({ success: false, message: "البريد الإلكتروني مستخدم بالفعل" });
    }

    const isNewUser = !user;

    if (!user) {
      const prefix =
        email.split("@")[0].replace(/[^a-zA-Z0-9._-]/g, "") || "user";
      try {
        user = await User.create({
          email,
          password: `Temp-${crypto.randomBytes(8).toString("hex")}`,
          isVerified: false,
          isActive: true,
        });
      } catch (err) {
        return res
          .status(400)
          .json({ success: false, message: validationMessage(err) });
      }
    }

    try {
      await sendOTP(user.email, user._id);
    } catch (err) {
      if (isNewUser) {
        try {
          await User.deleteOne({ _id: user._id });
        } catch (_) {}
      }
      return res.status(500).json({
        success: false,
        message: "فشل إرسال رمز التحقق",
        error: err.message,
      });
    }

    return res.status(201).json({
      success: true,
      message: "تم إرسال رمز التحقق إلى بريدك الإلكتروني.",
      userId: user._id,
      email: user.email,
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

/* ------------------------------- verifyEmail ------------------------------- */
const verifyEmail = async (req, res) => {
  try {
    const { userId, otp } = req.body;

    if (!mongoose.Types.ObjectId.isValid(userId)) {
      return res
        .status(400)
        .json({ success: false, message: "صيغة الـ ID غير صحيحة" });
    }

    const record = await Otp.findOne({
      userId,
      otp,
      type: "email_verification",
      consumed: false,
    }).sort({ createdAt: -1 });

    if (!record) {
      return res
        .status(400)
        .json({ success: false, message: "رمز التحقق غير صحيح" });
    }
    if (Date.now() > new Date(record.expiresAt).getTime()) {
      return res.status(400).json({
        success: false,
        message: "انتهت صلاحية رمز التحقق، اطلب رمزًا جديدًا",
      });
    }

    const user = await User.findByIdAndUpdate(
      userId,
      { isVerified: true },
      { returnDocument: "after" },
    );
    if (!user)
      return res
        .status(404)
        .json({ success: false, message: "الحساب غير موجود" });

    try {
      await Otp.deleteMany({ userId, type: "email_verification" });
    } catch (err) {
      console.error("verifyEmail: فشل مسح رموز التحقق", err.message);
    }

    const token = generateToken(user);

    return res.status(200).json({
      success: true,
      message: "تم التحقق من الحساب بنجاح، أكمل بياناتك",
      token,
      userId: user._id,
      email: user.email,
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      message: "فشل التحقق من الرمز",
      error: err.message,
    });
  }
};

/* ------------------------------ SecondRegister ----------------------------- */
const SecondRegister = async (req, res) => {
  try {
    const {
      userId,
      fullName,
      password,
      phoneNumber,
      NID,
      college,
      department,
    } = req.body;

    if (!mongoose.Types.ObjectId.isValid(userId)) {
      return res
        .status(400)
        .json({ success: false, message: "صيغة الـ ID غير صحيحة" });
    }

    const user = await User.findById(userId);
    if (!user)
      return res
        .status(404)
        .json({ success: false, message: "الحساب غير موجود" });

    if (!user.isVerified) {
      return res.status(400).json({
        success: false,
        message: "يجب تأكيد البريد الإلكتروني أولاً",
      });
    }

    if (user.fullName) {
      return res.status(409).json({
        success: false,
        message: "اكتمل التسجيل لهذا الحساب بالفعل",
      });
    }

    const academic = await resolveCollegeDepartment({ college, department });
    if (academic.error) {
      return res
        .status(academic.error.status)
        .json({ success: false, message: academic.error.message });
    }

    user.fullName = fullName;
    user.phoneNumber = phoneNumber;
    user.NID = NID;
    user.college = academic.college._id;
    user.department = academic.department._id;
    user.role = "applicant";
    user.password = password;

    try {
      await user.save();
    } catch (err) {
      return res
        .status(400)
        .json({ success: false, message: validationMessage(err) });
    }

    await user.populate(ACADEMIC_POPULATE);

    const token = generateToken(user);

    return res.status(200).json({
      success: true,
      message: "تم إكمال التسجيل بنجاح",
      token,
      user: sanitizeUser(user),
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

/* ---------------------------------- login ---------------------------------- */
const login = async (req, res) => {
  try {
    const { email, password } = req.body;

    const user = await User.findOne({ email }).populate(ACADEMIC_POPULATE);
    if (!user || !user.password) {
      return res.status(401).json({
        success: false,
        message: "البريد الإلكتروني أو كلمة المرور غير صحيحة",
      });
    }

    const ok = await bcrypt.compare(password, user.password);
    if (!ok) {
      return res.status(401).json({
        success: false,
        message: "البريد الإلكتروني أو كلمة المرور غير صحيحة",
      });
    }
    if (!user.isActive) {
      return res.status(403).json({
        success: false,
        message: "الحساب غير نشط، الرجاء التواصل مع المشرف",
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

    const token = generateToken(user);

    logActivity(req, {
      user,
      action: "login",
      details: { email: user.email },
    });

    return res.json({
      success: true,
      message: "تم تسجيل الدخول بنجاح",
      token,
      user: sanitizeUser(user),
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

/* -------------------------------- resendOTP -------------------------------- */
const resendOTP = async (req, res) => {
  try {
    const { userId } = req.body;

    if (!mongoose.Types.ObjectId.isValid(userId)) {
      return res
        .status(400)
        .json({ success: false, message: "صيغة الـ ID غير صحيحة" });
    }

    const user = await User.findById(userId);
    if (!user)
      return res
        .status(404)
        .json({ success: false, message: "الحساب غير موجود" });
    if (user.isVerified)
      return res
        .status(400)
        .json({ success: false, message: "الحساب مفعّل بالفعل" });

    await sendOTP(user.email, user._id);

    return res.status(200).json({
      success: true,
      message: "تم إعادة إرسال رمز التحقق بنجاح",
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      message: "فشل إرسال رمز التحقق",
      error: err.message,
    });
  }
};

/* --------------------------------- logout ---------------------------------- */
const logout = async (req, res) => {
  try {
    logActivity(req, {
      user: req.user,
      action: "logout",
      details: { email: req.user?.email },
    });
    return res.status(200).json({
      success: true,
      message: "تم تسجيل الخروج بنجاح",
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

/* -------------------------------- updateUser ------------------------------- */
const updateUser = async (req, res) => {
  try {
    const userId = req.params.userId || req.params.id || req.body.userId;
    if (!userId)
      return res.status(400).json({ success: false, message: "userId مطلوب" });
    if (!mongoose.Types.ObjectId.isValid(userId)) {
      return res
        .status(400)
        .json({ success: false, message: "صيغة الـ ID غير صحيحة" });
    }

    const user = await User.findById(userId);
    if (!user)
      return res
        .status(404)
        .json({ success: false, message: "الحساب غير موجود" });

    const isSelf = String(req.user.id) === String(user._id);
    const isPrivileged = ADMIN_LIKE_ROLES.includes(req.user.role);
    if (!isSelf && !isPrivileged) {
      return res
        .status(403)
        .json({
          success: false,
          message: "غير مصرح لك بتعديل بيانات هذا المستخدم",
        });
    }

    const forbidden = forbiddenSupervisorTarget(req.user, user);
    if (forbidden) {
      return res
        .status(forbidden.status)
        .json({ success: false, message: forbidden.message });
    }

    const {
      fullName,
      password,
      phoneNumber,
      NID,
      college,
      department,
      role,
      isActive,
      isVerified,
    } = req.body;

    if (role) {
      if (req.user.role !== "admin") {
        return res
          .status(403)
          .json({ success: false, message: "مجرد الأدمن يقدر يغير الدور" });
      }
      user.role = role;
    }

    // college/ department مبعوتين كـ ObjectId — بنتحقق إنهم موجودين فعلاً،
    // وإن القسم المختار بيتبع الكلية (سواء الجديدة أو الحالية).
    if (college || department) {
      const academic = await resolveCollegeDepartment({
        college,
        department,
        currentCollege: user.college,
      });

      if (academic.error) {
        return res
          .status(academic.error.status)
          .json({ success: false, message: academic.error.message });
      }

      if (academic.college) user.college = academic.college._id;
      if (academic.department) user.department = academic.department._id;
    }

    if (fullName) user.fullName = fullName;
    if (phoneNumber) user.phoneNumber = phoneNumber;
    if (NID) user.NID = NID;
    if (password) user.password = password;
    if (isActive !== undefined) user.isActive = isActive;
    if (isVerified !== undefined) user.isVerified = isVerified;

    try {
      await user.save();
    } catch (err) {
      return res
        .status(400)
        .json({ success: false, message: validationMessage(err) });
    }

    await user.populate(ACADEMIC_POPULATE);

    const token = generateToken(user);

    return res.status(200).json({
      success: true,
      message: "تم تحديث البيانات بنجاح",
      token,
      user: sanitizeUser(user),
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

/* ------------------------------- createApplicant ------------------------------ */
const createApplicant = async (req, res) => {
  try {
    const {
      email,
      password,
      fullName,
      phoneNumber,
      NID,
      college,
      department,
    } = req.body;

    const prefix =
      email.split("@")[0].replace(/[^a-zA-Z0-9._-]/g, "") || "user";
    
    const result = await createUserWithRole("applicant", {
      email,
      password,
      fullName,
      phoneNumber,
      NID,
      college,
      department,
    });
    if (result.error) {
      return res
        .status(result.error.status)
        .json({ success: false, message: result.error.message });
    }

    return res.status(201).json({
      success: true,
      message: "تم إنشاء الحساب بنجاح",
      user: sanitizeUser(result.user),
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

/* -------------------------------- createAdmin ------------------------------- */
const createAdmin = async (req, res) => {
  try {
    const { email, password, fullName, phoneNumber, NID } = req.body;

    const result = await createUserWithRole("admin", {
      email,
      password,
      fullName,
      phoneNumber,
      NID,
    });
    if (result.error) {
      return res
        .status(result.error.status)
        .json({ success: false, message: result.error.message });
    }

    return res.status(201).json({
      success: true,
      message: "تم إنشاء حساب الأدمن بنجاح",
      user: sanitizeUser(result.user),
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

/* ------------------------------- createSupervisor ------------------------------ */
const createSupervisor = async (req, res) => {
  try {
    const { email, password, fullName, phoneNumber, NID } = req.body;

    const result = await createUserWithRole("supervisor", {
      email,
      password,
      fullName,
      phoneNumber,
      NID,
    });
    if (result.error) {
      return res
        .status(result.error.status)
        .json({ success: false, message: result.error.message });
    }

    return res.status(201).json({
      success: true,
      message: "تم إنشاء حساب المشرف بنجاح",
      user: sanitizeUser(result.user),
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

/* ------------------------------- createJudgment ------------------------------ */
const createJudgment = async (req, res) => {
  try {
    const {
      email,
      password,
      fullName,
      phoneNumber,
      NID,
      college,
      department,
    } = req.body;

    const result = await createUserWithRole("judge", {
      email,
      password,
      fullName,
      phoneNumber,
      NID,
      college,
      department,
    });
    if (result.error) {
      return res
        .status(result.error.status)
        .json({ success: false, message: result.error.message });
    }

    return res.status(201).json({
      success: true,
      message: "تم إنشاء حساب الحُكم بنجاح",
      user: sanitizeUser(result.user),
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

/* -------------------------------- deleteUser -------------------------------- */
const deleteUser = async (req, res) => {
  try {
    const id = req.params.id || req.params.userId || req.body.userId;
    if (!id)
      return res.status(400).json({ success: false, message: "userId مطلوب" });
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res
        .status(400)
        .json({ success: false, message: "صيغة الـ ID غير صحيحة" });
    }

    const targetUser = await User.findById(id);
    if (!targetUser)
      return res
        .status(404)
        .json({ success: false, message: "المستخدم غير موجود" });

    const forbidden = forbiddenSupervisorTarget(req.user, targetUser);
    if (forbidden) {
      return res
        .status(forbidden.status)
        .json({ success: false, message: forbidden.message });
    }

    const user = await User.findByIdAndDelete(id);

    logActivity(req, {
      user: req.user,
      action: "delete_user",
      details: { targetUserId: id },
    });

    return res.json({ success: true, message: "تم حذف المستخدم بنجاح" });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

/* --------------------------- sendForgotPasswordOTP -------------------------- */
const sendForgotPasswordOTP = async (req, res) => {
  try {
    const { email } = req.body;

    const user = await User.findOne({ email });

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "البريد الإلكتروني غير مسجل",
      });
    }

    await sendPasswordResetOTP(user.email, user._id);

    return res.status(200).json({
      success: true,
      message: "لو البريد الإلكتروني مسجل، هيتبعتلك رمز تحقق",
      userId: user._id,
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      message: "فشل إرسال رمز التحقق",
      error: err.message,
    });
  }
};

/* ------------------------------ verifyResetOTP ------------------------------ */
const verifyResetOTP = async (req, res) => {
  try {
    const { userId, otp } = req.body;

    if (!mongoose.Types.ObjectId.isValid(userId)) {
      return res
        .status(400)
        .json({ success: false, message: "صيغة الـ ID غير صحيحة" });
    }

    const record = await Otp.findOne({
      userId,
      otp,
      type: "password_reset",
      consumed: false,
    }).sort({ createdAt: -1 });

    if (!record) {
      return res
        .status(400)
        .json({ success: false, message: "رمز التحقق غير صحيح" });
    }
    if (Date.now() > new Date(record.expiresAt).getTime()) {
      return res.status(400).json({
        success: false,
        message: "انتهت صلاحية الرمز، اطلب رمزًا جديدًا",
      });
    }

    const user = await User.findById(userId);
    if (!user)
      return res
        .status(404)
        .json({ success: false, message: "الحساب غير موجود" });

    record.consumed = true;
    await record.save();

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
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

/* ------------------------------- resetpassword ------------------------------ */
const resetpassword = async (req, res) => {
  try {
    const { resetToken, newpassword } = req.body;

    let decoded;
    try {
      decoded = jwt.verify(resetToken, process.env.JWT_SECRET);
    } catch (err) {
      return res.status(400).json({
        success: false,
        message: "انتهت صلاحية التحقق، أعد الخطوات من الأول",
      });
    }
    if (
      !decoded ||
      decoded.tokenType !== "password_reset" ||
      !decoded.id ||
      !decoded.otpRecordId
    ) {
      return res
        .status(400)
        .json({ success: false, message: "رمز التحقق غير صالح" });
    }

    const record = await Otp.findOne({
      _id: decoded.otpRecordId,
      userId: decoded.id,
      type: "password_reset",
    });
    if (!record) {
      return res.status(400).json({
        success: false,
        message: "تم استخدام هذا الرمز من قبل، أعد الخطوات من الأول",
      });
    }

    const user = await User.findById(decoded.id);
    if (!user)
      return res
        .status(404)
        .json({ success: false, message: "الحساب غير موجود" });

    user.password = newpassword;

    try {
      await user.save();
    } catch (err) {
      return res
        .status(400)
        .json({ success: false, message: validationMessage(err) });
    }

    try {
      await Otp.deleteOne({ _id: record._id });
    } catch (err) {
      console.error("resetpassword: فشل مسح سجل الرمز", err.message);
    }

    return res.status(200).json({
      success: true,
      message: "تم تغيير كلمة المرور بنجاح",
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

/* ------------------------------- getAllUsers ------------------------------- */
const getAllUsers = async (req, res) => {
  try {
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(
      Math.max(parseInt(req.query.limit, 10) || 20, 1),
      100,
    );

    const filter = {};
    if (req.query.role) filter.role = String(req.query.role).trim();

    const total = await User.countDocuments(filter);
    const users = await User.find(filter)
      .select("-password")
      .populate(ACADEMIC_POPULATE)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit);

    return res.json({
      success: true,
      total,
      page,
      pages: Math.ceil(total / limit) || 1,
      users: users.map(sanitizeUser),
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

/* ------------------------------- getUserById ------------------------------ */
const getUserById = async (req, res) => {
  try {
    const id = req.params.id || req.params._id;
    if (!id)
      return res.status(400).json({ success: false, message: "userId مطلوب" });
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res
        .status(400)
        .json({ success: false, message: "صيغة الـ ID غير صحيحة" });
    }
    const user = await User.findById(id)
      .select("-password")
      .populate(ACADEMIC_POPULATE);
    if (!user)
      return res
        .status(404)
        .json({ success: false, message: "المستخدم غير موجود" });

    return res.json({ success: true, user: sanitizeUser(user) });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
};

/* ------------------------------ stats ------------------------------ */
const stats = async (req, res) => {
  try {
    const usersCount = await User.countDocuments();
    const applicantsCount = await User.countDocuments({ role: "applicant" });
    const judgesCount = await User.countDocuments({ role: "judge" });
    const adminsCount = await User.countDocuments({ role: "admin" });
    const supervisorsCount = await User.countDocuments({ role: "supervisor" });
    const activeUsersCount = await User.countDocuments({ isActive: true });
    const inactiveUsersCount = await User.countDocuments({ isActive: false });

    return res.status(200).json({
      success: true,
      data: {
        totalUsers: usersCount,
        usersByRole: {
          applicants: applicantsCount,
          judges: judgesCount,
          admins: adminsCount,
          supervisors: supervisorsCount,
        },
        usersByStatus: {
          active: activeUsersCount,
          inactive: inactiveUsersCount,
        },
      },
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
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
