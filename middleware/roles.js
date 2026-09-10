function isAdmin(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ success: false, message: "غير مصرح" });
  }
  if (req.user.role === "admin") {
    return next();
  }
  return res
    .status(403)
    .json({ success: false, message: "مجرد الأدمن يقدر يدخل هنا" });
}

function isJudge(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ success: false, message: "غير مصرح" });
  }
  if (req.user.role === "judge") {
    return next();
  }
  return res
    .status(403)
    .json({ success: false, message: "مجرد الحُكام يقدروا يدخلوا هنا" });
}

function isSupervisor(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ success: false, message: "غير مصرح" });
  }
  if (req.user.role === "supervisor") {
    return next();
  }
  return res
    .status(403)
    .json({ success: false, message: "مجرد المشرفين يقدروا يدخلوا هنا" });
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

module.exports = { isAdmin, isJudge, isSupervisor, allowRoles };
