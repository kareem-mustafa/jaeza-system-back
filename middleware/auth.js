const jwt = require("jsonwebtoken");
const { promisify } = require("util");

if (!process.env.JWT_SECRET) {
  throw new Error("JWT_SECRET is not configured");
}

const unauthorized = (res, message) =>
  res.status(401).json({ success: false, message });

async function auth(req, res, next) {
  const { authorization } = req.headers;

  if (!authorization) {
    return unauthorized(res, "يجب تسجيل الدخول أولاً");
  }

  // يدعم "Bearer <token>" أو التوكن خام
  const token = authorization.startsWith("Bearer ")
    ? authorization.slice(7).trim()
    : authorization.trim();

  if (!token) {
    return unauthorized(res, "يجب تسجيل الدخول أولاً");
  }

  try {
    const decoded = await promisify(jwt.verify)(token, process.env.JWT_SECRET, {
      algorithms: ["HS256"],
    });

    if (!decoded.id) {
      return unauthorized(res, "التوكن غير صالح");
    }

    req.user = {
      _id: decoded.id,
      role: decoded.role,
      email: decoded.email,
      fullName: decoded.fullName,
      phoneNumber: decoded.phoneNumber,
      college: decoded.college,
      department: decoded.department,
      isActive: decoded.isActive,
      isVerified: decoded.isVerified,
    };

    const providedIds = [req.body?.id, req.body?.userId].filter(
      (id) => id !== undefined && id !== null && id !== "",
    );

    if (
      providedIds.length > 0 &&
      req.user.role !== "admin" &&
      providedIds.some((id) => String(id) !== String(req.user._id))
    ) {
      return res
        .status(403)
        .json({
          success: false,
          message: "غير مسموح لك بالوصول إلى هذا الحساب",
        });
    }

    next();
  } catch (err) {
    if (err.name === "TokenExpiredError") {
      return unauthorized(res, "انتهت صلاحية الجلسة، سجّل الدخول مرة أخرى");
    }
    return unauthorized(res, "التوكن غير صالح");
  }
}

const allowRoles = (...roles) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ success: false, message: "غير مصرح" });
    }

    if (!roles.includes(req.user.role)) {
      return res
        .status(403)
        .json({ success: false, message: "الصلاحية غير كافية" });
    }

    next();
  };
};

module.exports = auth;
module.exports.allowRoles = allowRoles;
