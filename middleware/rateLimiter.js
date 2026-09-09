const { rateLimit, ipKeyGenerator } = require("express-rate-limit");

const emailAwareKeyGenerator = (req, res) => {
  const ip = ipKeyGenerator(req.ip);
  const email = req.body?.email
    ? String(req.body.email).toLowerCase().trim()
    : null;
  return email ? `${ip}:${email}` : ip;
};

const userIdAwareKeyGenerator = (req, res) => {
  const ip = ipKeyGenerator(req.ip);
  const userId = req.body?.userId || req.params?.userId || null;
  return userId ? `${ip}:${userId}` : ip;
};

// عام: كل الراوتس — 100 طلب / دقيقة / IP
const generalLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 100,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    message: "تم تجاوز الحد المسموح، حاول بعد 60 ثانية",
    code: "RATE_LIMITED",
  },
});

// تسجيل / دخول / باسورد — 10 طلبات / دقيقة / (IP + email)
const authLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: emailAwareKeyGenerator,
  skipSuccessfulRequests: true,
  message: {
    message: "تم تجاوز محاولات التسجيل، حاول بعد 60 ثانية",
    code: "AUTH_RATE_LIMITED",
  },
});

// OTP — 2 طلب / دقيقة / (IP + userId) لمنع السبام
const otpLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 2,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: userIdAwareKeyGenerator,
  message: {
    message: "تم تجاوز محاولات التحقق، حاول بعد 60 ثانية",
    code: "OTP_RATE_LIMITED",
  },
});

// كتابة (إنشاء/تعديل/حذف) — 60 طلب / دقيقة / IP
const writeLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    message: "تم تجاوز حدود الطلبات، حاول بعد 60 ثانية",
    code: "WRITE_RATE_LIMITED",
  },
});

module.exports = { generalLimiter, authLimiter, otpLimiter, writeLimiter };