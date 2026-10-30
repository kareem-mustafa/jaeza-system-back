const { rateLimit, ipKeyGenerator } = require("express-rate-limit");
const { GLOBAL_ERRORS } = require("../config/formRules");

const MINUTE = 60 * 1000;

const createLimiter = ({ windowMs, limit, code, ...options }) =>
  rateLimit({
    windowMs,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (req, res) => {
      const resetTime = req.rateLimit?.resetTime;
      const ms = resetTime ? resetTime.getTime() - Date.now() : windowMs;
      const retryAfter = Math.max(1, Math.ceil(ms / 1000));
      res.status(429).json({
        success: false,
        code,
        ...GLOBAL_ERRORS[code],
        hint: `${GLOBAL_ERRORS[code].hint} يُرجى إعادة المحاولة بعد ${retryAfter} ثانية.`,
        retryAfter,
      });
    },
    ...options,
  });

// الـ key هو الإيميل بس (لو مفيش إيميل في الطلب بيرجع للـ IP)
const emailKey = (req) => {
  const email =
    typeof req.body?.email === "string"
      ? req.body.email.toLowerCase().trim()
      : "";
  return email || ipKeyGenerator(req.ip);
};

// الـ key هو الـ userId بس (لو مفيش userId بيرجع للـ IP)
const userIdKey = (req) => {
  const id = req.body?.userId || req.params?.userId;
  return id ? String(id) : ipKeyGenerator(req.ip);
};

// عام: كل الراوتس — 100 طلب / دقيقة
const generalLimiter = createLimiter({
  windowMs: MINUTE,
  limit: 100,
  code: "RATE_LIMITED",
});

// تسجيل / دخول / باسورد — 10 محاولات فاشلة / 5 دقايق / email
const authLimiter = createLimiter({
  windowMs: 5 * MINUTE,
  limit: 10,
  code: "AUTH_RATE_LIMITED",
  keyGenerator: emailKey,
  skipSuccessfulRequests: true,
});

// OTP — 3 طلبات / 5 دقايق / userId
const otpLimiter = createLimiter({
  windowMs: 5 * MINUTE,
  limit: 3,
  code: "OTP_RATE_LIMITED",
  keyGenerator: userIdKey,
});

// كتابة (إنشاء/تعديل/حذف) — 60 طلب / دقيقة
const writeLimiter = createLimiter({
  windowMs: MINUTE,
  limit: 60,
  code: "WRITE_RATE_LIMITED",
});

module.exports = { generalLimiter, authLimiter, otpLimiter, writeLimiter };
