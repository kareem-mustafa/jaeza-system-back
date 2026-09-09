const ActivityLog = require("../models/global/ActivityLog");

const SENSITIVE_KEYS = new Set([
  "password",
  "newpassword",
  "confirmpassword",
  "otp",
  "token",
  "authorization",
]);

// بيشيل أي null/undefined على أي مستوى (مش بس أول مستوى)
// وبيعمل redact لأي key حساس، وبيقصّر الـ strings الطويلة
const clean = (value) => {
  if (value === null || value === undefined) return undefined;

  if (Array.isArray(value)) {
    const arr = value
      .slice(0, 20)
      .map(clean)
      .filter((v) => v !== undefined);
    return arr.length ? arr : undefined;
  }

  if (typeof value === "object") {
    // ObjectId / Date / other class instances: don't tear them apart
    if (typeof value.toJSON === "function" || value.constructor?.name !== "Object") {
      return value;
    }
    const out = {};
    for (const [k, v] of Object.entries(value).slice(0, 30)) {
      if (SENSITIVE_KEYS.has(k.toLowerCase())) {
        out[k] = "[REDACTED]";
        continue;
      }
      const cleaned = clean(v);
      if (cleaned !== undefined) out[k] = cleaned;
    }
    return Object.keys(out).length ? out : undefined;
  }

  if (typeof value === "string") {
    if (value.trim() === "") return undefined;
    return value.length > 500 ? value.slice(0, 500) + "...[TRUNCATED]" : value;
  }

  return value;
};

const persist = (doc) => {
  const cleaned = clean(doc) || {};
  ActivityLog.create(cleaned).catch((err) =>
    console.error("activity log failed:", err.message),
  );
};

const identify = (req, user) => {
  if (user) {
    return {
      userId: user._id || user.id,
      email: user.email,
      username: user.username || user.userName,
      role: user.role,
    };
  }

  const body = req.body || {};
  const query = req.query || {};
  const params = req.params || {};

  const email = body.email || query.email;
  const username = body.username || query.username;
  const userId = body.userId || params.userId || params.id || query.userId;

  return {
    userId,
    email: email ? String(email).toLowerCase().trim() : undefined,
    username,
  };
};

const actionFromRoute = (req) => {
  const cleanPath = (req.originalUrl || req.path || "")
    .split("?")[0]
    .replace(/^\/api\//, "")
    .replace(/\/+$/, "")
    .replace(/\//g, "_");
  return cleanPath || "unknown_route";
};

const logActivity = (
  req,
  { user = null, action = null, details = null, statusCode = null } = {},
) => {
  req._skipAutoLog = true;
  persist({
    ...identify(req, user || req.user),
    action: action || actionFromRoute(req),
    method: req.method,
    path: req.originalUrl || req.path,
    userAgent: req.headers["user-agent"],
    statusCode,
    durationMs: req._startTime ? Date.now() - req._startTime : undefined,
    details,
  });
};

const activityLogger = (req, res, next) => {
  req._startTime = Date.now();
  res.on("finish", () => {
    if (req._skipAutoLog) return;
    persist({
      ...identify(req, req.user),
      action: actionFromRoute(req),
      method: req.method,
      path: req.originalUrl || req.path,
      userAgent: req.headers["user-agent"],
      statusCode: res.statusCode,
      durationMs: Date.now() - req._startTime,
      details: { query: req.query, body: req.body },
    });
  });
  next();
};

module.exports = { activityLogger, logActivity };