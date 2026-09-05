const ActivityLog = require("../models/global/ActivityLog");

const SENSITIVE_KEYS = new Set([
  "password",
  "newPassword",
  "confirmPassword",
  "otp",
  "token",
  "authorization",
]);

const redact = (value) => {
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) return value.map(redact).slice(0, 20);
  if (typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value).slice(0, 30)) {
      out[k] = SENSITIVE_KEYS.has(k.toLowerCase()) ? "[REDACTED]" : redact(v);
    }
    return out;
  }
  if (typeof value === "string" && value.length > 500) {
    return value.slice(0, 500) + "...[TRUNCATED]";
  }
  return value;
};

const persist = (doc) => {
  ActivityLog.create(doc).catch((err) =>
    console.error("activity log failed:", err.message),
  );
};

const userSnapshot = (user) => {
  if (!user) return { userId: null, email: null, username: null, role: null };
  return {
    userId: user._id || user.id || null,
    email: user.email || null,
    username: user.username || user.userName || null,
    role: user.role || null,
  };
};

const logActivity = (
  req,
  { user = null, action = "action", details = null, statusCode = null } = {},
) => {
  req._skipAutoLog = true;
  persist({
    ...userSnapshot(user || req.user),
    action,
    method: req.method,
    path: req.originalUrl || req.path,
    userAgent: req.headers["user-agent"] || null,
    statusCode,
    durationMs: req._startTime ? Date.now() - req._startTime : undefined,
    details: redact(details),
  });
};
const activityLogger = (req, res, next) => {
  req._startTime = Date.now();
  res.on("finish", () => {
    if (req._skipAutoLog) return; 
    persist({
      ...userSnapshot(req.user),
      action: "request",
      method: req.method,
      path: req.originalUrl || req.path,
      userAgent: req.headers["user-agent"] || null,
      statusCode: res.statusCode,
      durationMs: Date.now() - req._startTime,
      details: redact({ query: req.query, body: req.body }),
    });
  });
  next();
};

module.exports = { activityLogger, logActivity };
