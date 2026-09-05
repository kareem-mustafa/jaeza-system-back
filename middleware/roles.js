function isAdmin(req, res, next) {
  if (req.user.role === "admin") {
    return next();
  }
  return res.status(403).json({ message: "Access denied. Admins only." });
}

function isJudge(req, res, next) {
  if (req.user.role === "judge") {
    return next();
  }
  return res.status(403).json({ message: "Access denied. Judges only." });
}

function isSupervisor(req, res, next) {
  if (req.user.role === "supervisor") {
    return next();
  }
  return res.status(403).json({ message: "Access denied. Supervisors only." });
}
const allowRoles = (...roles) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        message: "Unauthorized",
      });
    }

    if (!roles.includes(req.user.role)) {
      return res.status(403).json({
        message: "Access denied",
      });
    }

    next();
  };
};
module.exports = { isAdmin, isJudge, isSupervisor, allowRoles };
