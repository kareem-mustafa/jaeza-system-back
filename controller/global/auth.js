const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const crypto = require("crypto");
const User = require("../../models/global/User");
const Otp = require("../../models/global/Otp");
const { sendOTP, sendPasswordResetOTP } = require("../../utils/nodemailer");
const { logActivity } = require("../../middleware/activityLogger");

const sanitizeUser = (user) => ({
  id: user._id,
  email: user.email,
  username: user.username,
  fullName: user.fullName,
  phoneNumber: user.phoneNumber,
  role: user.role,
  NID: user.NID,
  college: user.college,
  department: user.department,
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

/* ------------------------------ FirstRegister ------------------------------ */
const FirstRegister = async (req, res) => {
  try {
    let { email } = req.body;
    if (!email) {
      return res.status(400).json({ message: "البريد الإلكتروني مطلوب" });
    }
    email = String(email).toLowerCase().trim();

    let user = await User.findOne({ email });

    if (user && user.isVerified) {
      return res
        .status(400)
        .json({ message: "البريد الإلكتروني مستخدم بالفعل" });
    }

    if (!user) {
      const prefix =
        email.split("@")[0].replace(/[^a-zA-Z0-9._-]/g, "") || "user";
      try {
        user = await User.create({
          email,
          username: `${prefix}_${Date.now().toString().slice(-5)}`,
          password: `Temp-${crypto.randomBytes(8).toString("hex")}`,
          isVerified: false,
          isActive: true,
        });
      } catch (err) {
        return res.status(400).json({ message: validationMessage(err) });
      }
    }

    await sendOTP(user.email, user._id);

    return res.status(201).json({
      message: "تم إرسال رمز التحقق إلى بريدك الإلكتروني.",
      userId: user._id,
      email: user.email,
    });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
};

/* ------------------------------- verifyEmail ------------------------------- */
const verifyEmail = async (req, res) => {
  try {
    const { userId, otp } = req.body;
    if (!userId || !otp) {
      return res.status(400).json({ message: "userId ورمز التحقق مطلوبان" });
    }

    const record = await Otp.findOne({
      userId,
      otp: String(otp).trim(),
      type: "email_verification",
      consumed: false,
    }).sort({ createdAt: -1 });

    if (!record) {
      return res.status(400).json({ message: "رمز التحقق غير صحيح" });
    }
    if (Date.now() > new Date(record.expiresAt).getTime()) {
      return res
        .status(400)
        .json({ message: "انتهت صلاحية رمز التحقق، اطلب رمزًا جديدًا" });
    }

    await Otp.deleteMany({ userId, type: "email_verification" });

    const user = await User.findByIdAndUpdate(
      userId,
      { isVerified: true },
      { new: true },
    );
    if (!user) return res.status(404).json({ message: "الحساب غير موجود" });

    const token = jwt.sign(
      {
        id: user._id,
        role: user.role,
        userName: user.username,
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

    return res.status(200).json({
      message: "تم التحقق من الحساب بنجاح، أكمل بياناتك",
      token,
      userId: user._id,
      email: user.email,
    });
  } catch (err) {
    return res
      .status(500)
      .json({ message: "فشل التحقق من الرمز", error: err.message });
  }
};

/* ------------------------------ SecondRegister ----------------------------- */
const SecondRegister = async (req, res) => {
  try {
    const {
      userId,
      username,
      fullName,
      password,
      phoneNumber,
      NID,
      college,
      department,
    } = req.body;

    if (!userId) {
      return res
        .status(400)
        .json({ message: "بيانات المستخدم غير مكتملة (userId مفقود)" });
    }

    const user = await User.findById(userId);
    if (!user) return res.status(404).json({ message: "الحساب غير موجود" });

    if (!user.isVerified) {
      return res
        .status(400)
        .json({ message: "يجب تأكيد البريد الإلكتروني أولاً" });
    }

    if (
      !username ||
      !fullName ||
      !password ||
      !phoneNumber ||
      !NID ||
      !college ||
      !department
    ) {
      return res.status(400).json({ message: "جميع الحقول مطلوبة" });
    }

    const nidOwner = await User.findOne({
      NID: String(NID).trim(),
      _id: { $ne: user._id },
    });
    if (nidOwner) {
      return res.status(400).json({ message: "الرقم القومي مسجل بالفعل" });
    }

    user.username = String(username).trim();
    user.fullName = String(fullName).trim();
    user.phoneNumber = String(phoneNumber).trim();
    user.NID = String(NID).trim();
    user.college = String(college).trim();
    user.department = String(department).trim();
    user.password = password;
    try {
      await user.save();
    } catch (err) {
      return res.status(400).json({ message: validationMessage(err) });
    }

    const token = jwt.sign(
      {
        id: user._id,
        role: user.role,
        userName: user.username,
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

    return res.status(200).json({
      message: "تم إكمال التسجيل بنجاح",
      token,
      user: sanitizeUser(user),
    });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
};

/* ---------------------------------- login ---------------------------------- */
const login = async (req, res) => {
  try {
    let { email, password } = req.body;
    if (!email || !password) {
      return res
        .status(400)
        .json({ message: "البريد الإلكتروني وكلمة المرور مطلوبان" });
    }
    email = String(email).toLowerCase().trim();

    const user = await User.findOne({ email });
    if (!user || !user.password) {
      logActivity(req, {
        action: "login_failed",
        details: { email, reason: "user_not_found" },
        statusCode: 401,
      });
      return res
        .status(401)
        .json({ message: "البريد الإلكتروني أو كلمة المرور غير صحيحة" });
    }

    const ok = await bcrypt.compare(password, user.password);
    if (!ok) {
      logActivity(req, {
        user,
        action: "login_failed",
        details: { email, reason: "wrong_password" },
        statusCode: 401,
      });
      return res
        .status(401)
        .json({ message: "البريد الإلكتروني أو كلمة المرور غير صحيحة" });
    }
    if (!user.isActive) {
      return res
        .status(403)
        .json({ message: "الحساب غير نشط، الرجاء التواصل مع المشرف" });
    }
    if (!user.isVerified) {
      return res.status(403).json({
        message: "يجب تأكيد البريد الإلكتروني أولاً",
        userId: user._id,
        email: user.email,
      });
    }

    const token = jwt.sign(
      {
        id: user._id,
        role: user.role,
        userName: user.username,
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

    logActivity(req, {
      user,
      action: "login",
      details: { email: user.email },
      statusCode: 200,
    });

    return res.json({
      message: "تم تسجيل الدخول بنجاح",
      token,
      user: sanitizeUser(user),
    });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
};

/* -------------------------------- resendOTP -------------------------------- */
const resendOTP = async (req, res) => {
  try {
    const userId = req.params.userId || req.body.userId;
    if (!userId) return res.status(400).json({ message: "userId مطلوب" });

    const user = await User.findById(userId);
    if (!user) return res.status(404).json({ message: "الحساب غير موجود" });
    if (user.isVerified)
      return res.status(400).json({ message: "الحساب مفعّل بالفعل" });

    await sendOTP(user.email, user._id);

    return res.status(200).json({ message: "تم إعادة إرسال رمز التحقق بنجاح" });
  } catch (err) {
    return res
      .status(500)
      .json({ message: "فشل إرسال رمز التحقق", error: err.message });
  }
};

/* --------------------------------- logout ---------------------------------- */
const logout = async (req, res) => {
  try {
    logActivity(req, {
      user: req.user,
      action: "logout",
      details: { email: req.user?.email },
      statusCode: 200,
    });
    return res.status(200).json({ message: "تم تسجيل الخروج بنجاح" });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
};

/* -------------------------------- updateUser ------------------------------- */
const updateUser = async (req, res) => {
  try {
    const userId = req.params.userId || req.params.id || req.body.userId;
    if (!userId) return res.status(400).json({ message: "userId مطلوب" });

    const user = await User.findById(userId);
    if (!user) return res.status(404).json({ message: "الحساب غير موجود" });

    const {
      username,
      fullName,
      password,
      phoneNumber,
      NID,
      college,
      department,
    } = req.body;

    if (NID && String(NID).trim() !== String(user.NID || "")) {
      const nidOwner = await User.findOne({
        NID: String(NID).trim(),
        _id: { $ne: user._id },
      });
      if (nidOwner) {
        return res.status(400).json({ message: "الرقم القومي مسجل بالفعل" });
      }
      user.NID = String(NID).trim();
    }
    if (username) user.username = String(username).trim();
    if (fullName) user.fullName = String(fullName).trim();
    if (phoneNumber) user.phoneNumber = String(phoneNumber).trim();
    if (college) user.college = String(college).trim();
    if (department) user.department = String(department).trim();
    if (password) user.password = password;

    try {
      await user.save();
    } catch (err) {
      return res.status(400).json({ message: validationMessage(err) });
    }

    const token = jwt.sign(
      {
        id: user._id,
        role: user.role,
        userName: user.username,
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

    return res.status(200).json({
      message: "تم تحديث البيانات بنجاح",
      token,
      user: sanitizeUser(user),
    });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
};

/* ------------------------------ createApplicant ---------------------------- */
const createApplicant = async (req, res) => {
  try {
    const {
      username,
      email,
      password,
      fullName,
      phoneNumber,
      NID,
      college,
      department,
    } = req.body;

    if (!username || !email || !password) {
      return res
        .status(400)
        .json({ message: "username والبريد الإلكتروني وكلمة المرور مطلوبة" });
    }

    const normalizedEmail = String(email).toLowerCase().trim();
    const exists = await User.findOne({ email: normalizedEmail });
    if (exists) {
      return res
        .status(400)
        .json({ message: "البريد الإلكتروني مستخدم بالفعل" });
    }

    let user;
    try {
      user = await User.create({
        username: String(username).trim(),
        email: normalizedEmail,
        password,
        fullName: fullName ? String(fullName).trim() : undefined,
        phoneNumber: phoneNumber ? String(phoneNumber).trim() : undefined,
        NID: NID ? String(NID).trim() : undefined,
        college: college ? String(college).trim() : undefined,
        department: department ? String(department).trim() : undefined,
        role: "applicant",
        isVerified: true,
        isActive: true,
      });
    } catch (err) {
      return res.status(400).json({ message: validationMessage(err) });
    }

    return res.status(201).json({
      message: "تم إنشاء الحساب بنجاح",
      user: sanitizeUser(user),
    });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
};

/* -------------------------------- deleteUser ------------------------------- */
const deleteUser = async (req, res) => {
  try {
    const id = req.params.id || req.params.userId || req.body.userId;
    if (!id) return res.status(400).json({ message: "userId مطلوب" });

    const user = await User.findByIdAndDelete(id);
    if (!user) return res.status(404).json({ message: "المستخدم غير موجود" });

    return res.json({ message: "تم حذف المستخدم بنجاح" });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
};

/* -------------------------------- getUsers -------------------------------- */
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
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit);

    return res.json({
      total,
      page,
      pages: Math.ceil(total / limit) || 1,
      users: users.map(sanitizeUser),
    });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
};

const getUserById = async (req, res) => {
  try {
    const id = req.params.id || req.params.userId;
    if (!id) return res.status(400).json({ message: "userId مطلوب" });

    const user = await User.findById(id).select("-password");
    if (!user) return res.status(404).json({ message: "المستخدم غير موجود" });

    return res.json({ user: sanitizeUser(user) });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
};

const getUsersByDepartment = async (req, res) => {
  try {
    const department = req.params.department || req.query.department;
    if (!department || !String(department).trim()) {
      return res.status(400).json({ message: "اسم القسم مطلوب" });
    }

    const users = await User.find({ department: String(department).trim() })
      .select("-password")
      .sort({ createdAt: -1 });

    return res.json({ count: users.length, users: users.map(sanitizeUser) });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
};

const getUsersByCollege = async (req, res) => {
  try {
    const college = req.params.college || req.query.college;
    if (!college || !String(college).trim()) {
      return res.status(400).json({ message: "اسم الكلية مطلوب" });
    }

    const users = await User.find({ college: String(college).trim() })
      .select("-password")
      .sort({ createdAt: -1 });

    return res.json({ count: users.length, users: users.map(sanitizeUser) });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
};

/* --------------------------- sendForgotPasswordOTP -------------------------- */
const sendForgotPasswordOTP = async (req, res) => {
  try {
    const { email } = req.body;

    if (!email) {
      return res.status(400).json({ message: "البريد الإلكتروني مطلوب" });
    }

    const user = await User.findOne({
      email: String(email).toLowerCase().trim(),
    });

    if (!user) {
      return res.status(404).json({
        exists: false,
        message: "البريد الإلكتروني غير موجود",
      });
    }

    await sendPasswordResetOTP(user.email, user._id);

    return res.status(200).json({
      exists: true,
      message: "تم إرسال رمز التحقق إلى بريدك الإلكتروني",
      userId: user._id,
    });
  } catch (err) {
    return res
      .status(500)
      .json({ message: "فشل إرسال رمز التحقق", error: err.message });
  }
};

/* ------------------------------ verifyResetOTP ------------------------------ */
const verifyResetOTP = async (req, res) => {
  try {
    const { userId, otp } = req.body;

    if (!userId || !otp) {
      return res.status(400).json({ message: "userId ورمز التحقق مطلوبان" });
    }

    const record = await Otp.findOne({
      userId,
      otp: String(otp).trim(),
      type: "password_reset",
      consumed: false,
    }).sort({ createdAt: -1 });

    if (!record) {
      return res.status(400).json({ message: "رمز التحقق غير صحيح" });
    }
    if (Date.now() > new Date(record.expiresAt).getTime()) {
      return res
        .status(400)
        .json({ message: "انتهت صلاحية الرمز، اطلب رمزًا جديدًا" });
    }

    const user = await User.findById(userId);
    if (!user) return res.status(404).json({ message: "الحساب غير موجود" });

    await Otp.deleteMany({ userId, type: "password_reset" });

    const resetToken = jwt.sign(
      { id: user._id, tokenType: "password_reset" },
      process.env.JWT_SECRET,
      { expiresIn: "10m" },
    );

    return res.status(200).json({
      message: "تم التحقق من الرمز، أدخل كلمة المرور الجديدة",
      resetToken,
      userId: user._id,
    });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
};

/* ------------------------------- resetpassword ------------------------------ */
const resetpassword = async (req, res) => {
  try {
    const { resetToken, newpassword } = req.body;

    if (!resetToken || !newpassword) {
      return res
        .status(400)
        .json({ message: "resetToken وكلمة المرور الجديدة مطلوبة" });
    }

    let decoded;
    try {
      decoded = jwt.verify(resetToken, process.env.JWT_SECRET);
    } catch (err) {
      return res
        .status(400)
        .json({ message: "انتهت صلاحية التحقق، أعد الخطوات من الأول" });
    }
    if (!decoded || decoded.tokenType !== "password_reset" || !decoded.id) {
      return res.status(400).json({ message: "رمز التحقق غير صالح" });
    }

    const user = await User.findById(decoded.id);
    if (!user) return res.status(404).json({ message: "الحساب غير موجود" });

    user.password = newpassword;

    try {
      await user.save();
    } catch (err) {
      return res.status(400).json({ message: validationMessage(err) });
    }

    return res.status(200).json({ message: "تم تغيير كلمة المرور بنجاح" });
  } catch (err) {
    return res.status(500).json({ message: err.message });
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
  deleteUser,
  sendForgotPasswordOTP,
  verifyResetOTP,
  resetpassword,
  getAllUsers,
  getUserById,
  getUsersByDepartment,
  getUsersByCollege,
};
