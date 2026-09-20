const jwt = require("jsonwebtoken");
const { promisify } = require("util");

if (!process.env.JWT_SECRET) {
  throw new Error("JWT_SECRET is not configured");
}

async function auth(req, res, next) {
  const { authorization } = req.headers;

  if (!authorization) {
    return res.status(401).json({ message: "You must be logged in" });
  }

  // يدعم "Bearer <token>" أو التوكن خام
  const token = authorization.startsWith("Bearer ")
    ? authorization.slice(7).trim()
    : authorization.trim();

  if (!token) {
    return res.status(401).json({ message: "You must be logged in" });
  }

  try {
    const decoded = await promisify(jwt.verify)(token, process.env.JWT_SECRET);

    req.user = {
      _id: decoded.id,
      role: decoded.role,
      userName: decoded.userName,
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
        .json({ message: "You are not allowed to access this account" });
    }

    next();
  } catch (err) {
    if (err.name === "TokenExpiredError") {
      return res.status(401).json({ message: "Token expired, please log in again" });
    }
    return res.status(401).json({ message: "Invalid token" });
  }
}

module.exports = auth;