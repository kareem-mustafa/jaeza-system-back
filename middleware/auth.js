const jwt = require("jsonwebtoken");
const { promisify } = require("util");
const { GLOBAL_ERRORS } = require("../config/formRules");

if (!process.env.JWT_SECRET) {
  throw new Error("JWT_SECRET is not configured");
}

async function auth(req, res, next) {
  const { authorization } = req.headers;

  if (!authorization) {
    return res
      .status(401)
      .json({ success: false, code: "UNAUTHENTICATED", ...GLOBAL_ERRORS.UNAUTHENTICATED });
  }

  // يدعم "Bearer <token>" أو التوكن خام
  const token = authorization.startsWith("Bearer ")
    ? authorization.slice(7).trim()
    : authorization.trim();

  if (!token) {
    return res
      .status(401)
      .json({ success: false, code: "UNAUTHENTICATED", ...GLOBAL_ERRORS.UNAUTHENTICATED });
  }

  try {
    const decoded = await promisify(jwt.verify)(token, process.env.JWT_SECRET, {
      algorithms: ["HS256"],
    });

    if (!decoded.id) {
      return res
        .status(401)
        .json({ success: false, code: "TOKEN_INVALID", ...GLOBAL_ERRORS.TOKEN_INVALID });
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
      return res.status(403).json({
        success: false,
        code: "FORBIDDEN_ACCOUNT_ACCESS",
        ...GLOBAL_ERRORS.FORBIDDEN_ACCOUNT_ACCESS,
      });
    }

    next();
  } catch (err) {
    if (err.name === "TokenExpiredError") {
      return res
        .status(401)
        .json({ success: false, code: "SESSION_EXPIRED", ...GLOBAL_ERRORS.SESSION_EXPIRED });
    }
    return res
      .status(401)
      .json({ success: false, code: "TOKEN_INVALID", ...GLOBAL_ERRORS.TOKEN_INVALID });
  }
}

const allowRoles = (...roles) => {
  return (req, res, next) => {
    if (!req.user) {
      return res
        .status(401)
        .json({ success: false, code: "UNAUTHENTICATED", ...GLOBAL_ERRORS.UNAUTHENTICATED });
    }

    if (!roles.includes(req.user.role)) {
      return res
        .status(403)
        .json({ success: false, code: "FORBIDDEN", ...GLOBAL_ERRORS.FORBIDDEN });
    }

    next();
  };
};

module.exports = auth;
module.exports.allowRoles = allowRoles;
