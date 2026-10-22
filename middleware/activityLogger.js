// بيسجّل نشاط المستخدمين في ActivityLog: تلقائياً من الـ middleware (حسب الـ route وجدول ACTIONS)
// أو يدوياً بـ logActivity، مع إخفاء البيانات الحساسة وتقصير القيم الكبيرة.
// فشل التسجيل مبيأثرش على الطلب.

"use strict";

const ActivityLog = require("../models/global/ActivityLog");
const { ACTIONS, DUPLICATE_KEYS } = require("./activityActions");

// ───────── الإعدادات ─────────

// أقصى عدد حقول بتظهر في نص الحدث (الباقي بيتلخّص "و3 حقول أخرى")
const MAX_VISIBLE_FIELDS = 3;

// حدود تنضيف الـ details قبل الحفظ
const MAX_ARRAY_ITEMS = 20;
const MAX_OBJECT_KEYS = 30;
const MAX_STRING_LENGTH = 500;
const MAX_DEPTH = 5;

const MAX_TITLE_LENGTH = 80;
const MAX_EMAIL_LENGTH = 254;
const MAX_USER_AGENT_LENGTH = 200;

// تسجيل الـ IP والـ User-Agent مع كل حدث
const INCLUDE_CLIENT_INFO = true;

// بادئات الـ mount اللي بتتشال من اسم الـ route (auth_login → login)
const MOUNT_PREFIXES = ["auth_"];

const GUEST_ACTOR = "زائر (بدون تسجيل دخول)";
const UNKNOWN_ACTOR = "غير معروف";

const READ_METHODS = new Set(["GET", "HEAD"]);
const WRITE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

const MESSAGES = {
  failureActionSuffix: " (فشل)",
  failureEventPrefix: "محاولة فاشلة: ",
  fieldsLabel: "الحقول",
  fieldsSeparator: "، ",
};

// ───────── Helpers ─────────

const isPlainObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

// أول قيمة نصية مش فاضية
const firstString = (...values) => values.find((v) => typeof v === "string" && v.trim())?.trim() ?? null;

// نص في سطر واحد: يشيل رموز التحكم والمسافات الزايدة ويقصّ الطويل
const singleLine = (text, max) => {
  const flat = String(text)
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return flat.length > max ? `${flat.slice(0, max)}…` : flat;
};

// هل الجزء من الـ URL معرّف (ObjectId / UUID / رقم)؟
const ID_LIKE_PATTERN =
  /^(?:[0-9a-f]{24}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|\d+)$/i;
const isIdLike = (segment) => ID_LIKE_PATTERN.test(segment);

// تحذير مرة واحدة (في التطوير فقط)
const warnedMessages = new Set();
const warnOnce = (message) => {
  if (process.env.NODE_ENV === "production" || warnedMessages.has(message)) return;
  warnedMessages.add(message);
  console.warn(`[activityLogger] ${message}`);
};

DUPLICATE_KEYS.forEach((key) => warnOnce(`duplicate ACTIONS key: ${key}`));

// ───────── الحقول الحساسة ─────────

// بنطبّع اسم الحقل (lowercase + شيل الرموز) وبعدين نطابق بـ pattern،
// عشان نمسك currentPassword / refreshToken / national_id ...
const SENSITIVE_PATTERN =
  /password|passwd|secret|token|authorization|cookie|apikey|jwt|credential|privatekey|session|cvv|cardnumber|nationalid|phone|^nid|nid$|^otp|otp$|^ssn|ssn$|^iban|iban$/;

const UNSAFE_KEYS = new Set(["__proto__", "constructor", "prototype"]);

const normalizeKey = (key) => String(key).toLowerCase().replace(/[^a-z0-9]/g, "");
const isSensitiveKey = (key) => SENSITIVE_PATTERN.test(normalizeKey(key));

// الأسماء العربية للحقول اللي بتظهر في نص الحدث (أسماء بس، مش قيم)
const FIELD_LABELS = new Map(
  Object.entries({
    title: "العنوان",
    name: "الاسم",
    description: "الوصف",
    image: "الصورة",
    images: "الصور",
    price: "السعر",
    startDate: "تاريخ البداية",
    endDate: "تاريخ النهاية",
    status: "الحالة",
    type: "النوع",
    category: "الفئة",
    order: "الترتيب",
    active: "الحالة (فعّال)",
    fullName: "الاسم الكامل",
    email: "البريد الإلكتروني",
    password: "كلمة المرور",
    currentPassword: "كلمة المرور الحالية",
    newPassword: "كلمة المرور الجديدة",
    phone: "رقم الهاتف",
    phoneNumber: "رقم الهاتف",
    NID: "الرقم القومي",
    scientificDegree: "الدرجة العلمية",
    university: "الجامعة",
    college: "الكلية",
    department: "القسم",
    role: "الدور",
    isActive: "حالة التفعيل",
    isVerified: "حالة التوثيق",
    awardId: "الجائزة",
    journalTitle: "عنوان المجلة",
    researchTitle: "عنوان البحث",
    researchUrl: "رابط البحث",
    journalUrl: "رابط المجلة",
    journalRole: "دور الباحث",
    isDrafted: "مسودة",
    publishDate: "تاريخ النشر",
    DOIFactor: "DOI",
    pageCountFrom: "الصفحة الابتدائية",
    pageCountTo: "الصفحة النهائية",
    referenceCode: "الرقم المرجعي",
    financialDetails: "التفاصيل المالية",
    isPaidByApplicant: "دفع الرسوم",
    internationalResearchEvaluation: "الأبحاث العلمية",
    internationalPublishing: "النشر الدولي",
    scientificActivity: "النشاط العلمي",
    evaluation: "التقييم",
    statusOfJudgment: "حكم المحكّم",
    attachments: "المرفقات",
    addJournals: "أبحاث مضافة",
    updateJournals: "أبحاث معدّلة",
    deleteJournals: "أبحاث محذوفة",
    judgeIds: "المحكّمون",
    judgmentIds: "المحكّمون",
  }),
);

// ───────── تحديد الفعل من الـ route ─────────

const toKey = (parts) => parts.filter(Boolean).join("_");

// تقسيم المسار لأجزاء بعد شيل /api و/api/v1
const splitPath = (path) =>
  String(path)
    .replace(/^\/?api(?:\/v\d+)?\//, "")
    .replace(/\/+$/, "")
    .split("/")
    .filter(Boolean);

// تعريف الـ route (ثابت لكل route) فبنخزّن نتيجته؛ الحد بيمنع النمو لو الـ baseUrl فيه معرّفات
const ROUTE_PATTERN_CACHE_MAX = 500;
const routePatternCache = new Map();

// اسم الـ route من تعريفه في Express (/:id بتتحول لـ *)
const patternFromRoute = (req) => {
  const routePath = req.route?.path;
  if (typeof routePath !== "string") return null;

  const fullPath = `${req.baseUrl || ""}${routePath}`;
  let pattern = routePatternCache.get(fullPath);

  if (pattern === undefined) {
    const parts = splitPath(fullPath).map((p) => (p.startsWith(":") || isIdLike(p) ? "*" : p));
    pattern = toKey(parts) || null;
    if (routePatternCache.size < ROUTE_PATTERN_CACHE_MAX) routePatternCache.set(fullPath, pattern);
  }
  return pattern;
};

const PARAM_NAME_SEGMENTS = new Set(["title", "type", "category", "status"]);

// بديل لو مفيش req.route: بنخمّن من الـ URL نفسه
const patternFromUrl = (req) => {
  const url = String(req.originalUrl || req.path || "").split("?")[0];
  const parts = splitPath(url);

  return toKey(
    parts.map((part, i) => {
      if (isIdLike(part)) return "*";
      if (i > 0 && PARAM_NAME_SEGMENTS.has(parts[i - 1])) return "*";
      return part;
    }),
  );
};

const actionFromRoute = (req) => patternFromRoute(req) || patternFromUrl(req) || "unknown";

// مفتاح الفعل المناسب: route+method الأول، وبعدين route لوحده (قراءة، أو تعديل مهم)
const matchKey = (route, method) => {
  const withMethod = `${route}_${method}`;
  if (ACTIONS[withMethod]) return withMethod;
  if (READ_METHODS.has(method)) return ACTIONS[route] ? route : null;
  return ACTIONS[route]?.important ? route : null;
};

const resolveActionKey = (req) => {
  const route = actionFromRoute(req);
  const candidates = [
    route,
    ...MOUNT_PREFIXES.filter((prefix) => route.startsWith(prefix)).map((prefix) => route.slice(prefix.length)),
  ];

  for (const candidate of candidates) {
    const key = matchKey(candidate, req.method);
    if (key) return key;
  }
  return `${route}_${req.method}`;
};

// ───────── بيانات الحدث ─────────

/*
 * الإيميل اللي بيظهر في الحدث. الأولوية للإيميل المستهدف (body/query/params)
 * قبل إيميل المستخدم الحالي، عشان إنشاء حساب بواسطة أدمن يتسجل بإيميل الحساب
 * الجديد مش إيميل الأدمن.
 */
const getEmail = (req, user) => {
  const email = firstString(req.body?.email, req.query?.email, req.params?.email, user?.email, req.user?.email);
  return email ? singleLine(email, MAX_EMAIL_LENGTH).toLowerCase() : null;
};

const getTitle = (req) => {
  const title = firstString(req.body?.title, req.body?.name, req.params?.title);
  return title ? singleLine(title, MAX_TITLE_LENGTH) : null;
};

const SAFE_KEY_PATTERN = /^[A-Za-z][A-Za-z0-9_.-]{0,39}$/;

// اسم الحقل للعرض: الاسم العربي، أو الاسم نفسه لو آمن، أو null لو حساس
const fieldLabel = (key) => {
  const label = FIELD_LABELS.get(key);
  if (label) return label;
  return !isSensitiveKey(key) && SAFE_KEY_PATTERN.test(key) ? key : null;
};

// صياغة "حقل آخر / حقلين آخرين / 5 حقول أخرى / 12 حقلاً آخر"
const remainingFieldsLabel = (n) => {
  if (n === 1) return "حقل آخر";
  if (n === 2) return "حقلين آخرين";
  if (n <= 10) return `${n} حقول أخرى`;
  return `${n} حقلاً آخر`;
};

// نص الحقول المتغيّرة: "الاسم، الوصف، السعر و3 حقول أخرى"
const getChangedFieldsLabel = (req) => {
  if (!isPlainObject(req.body)) return null;

  const labels = [...new Set(Object.keys(req.body).map(fieldLabel).filter(Boolean))];
  if (!labels.length) return null;
  if (labels.length <= MAX_VISIBLE_FIELDS) return labels.join(MESSAGES.fieldsSeparator);

  const visible = labels.slice(0, MAX_VISIBLE_FIELDS).join(MESSAGES.fieldsSeparator);
  return `${visible} و${remainingFieldsLabel(labels.length - MAX_VISIBLE_FIELDS)}`;
};

// بيبني نص الحدث، ويضيف العنوان والحقول والإيميل حسب `uses`
const composeEvent = (def, req, user) => {
  const uses = def.uses ?? [];
  let text = def.event ?? def.label;

  if (uses.includes("title")) {
    const title = getTitle(req);
    if (title) text += ` «${title}»`;
  }
  if (uses.includes("fields")) {
    const fields = getChangedFieldsLabel(req);
    if (fields) text += ` (${MESSAGES.fieldsLabel}: ${fields})`;
  }
  if (uses.includes("email")) {
    const email = getEmail(req, user);
    if (email) text += ` — ${email}`;
  }
  return text;
};

// ───────── بيانات الفاعل ─────────

// الـ actor بييجي من req.user بس. الإيميل في الـ body مش موثوق، فبنسجله في attemptedEmail
const getActor = (req, user) => {
  const u = user || req.user;
  if (!u) return GUEST_ACTOR;
  return firstString(u.fullName, u.name, u.email) ?? UNKNOWN_ACTOR;
};

const getAttemptedEmail = (req, user) => {
  if (user || req.user) return {};
  const email = getEmail(req);
  return email ? { attemptedEmail: email } : {};
};

// بيانات تعريف المستخدم (id / email / role) لو مسجّل دخول
const identifyUser = (req, user) => {
  const u = user || req.user;
  return u ? { userId: u._id || u.id, email: u.email, role: u.role } : {};
};

const getClientInfo = (req) => {
  if (!INCLUDE_CLIENT_INFO) return {};

  const userAgent = firstString(req.headers?.["user-agent"]);
  return {
    ip: typeof req.ip === "string" ? req.ip.replace(/^::ffff:/, "") : undefined,
    userAgent: userAgent ? singleLine(userAgent, MAX_USER_AGENT_LENGTH) : undefined,
  };
};

// ───────── التنضيف والحفظ ─────────

/*
 * تنضيف أي قيمة قبل الحفظ: بيشيل الفاضي والدوال، بيخفي الحقول الحساسة [REDACTED]،
 * بيقصّ النصوص والمصفوفات والعمق، وبيتفادى المراجع الدائرية.
 */
const clean = (value, depth = 0, ancestors = new WeakSet()) => {
  if (value === null || value === undefined) return undefined;

  switch (typeof value) {
    case "function":
    case "symbol":
      return undefined;
    case "bigint":
      return value.toString();
    case "string":
      if (value.trim() === "") return undefined;
      return value.length > MAX_STRING_LENGTH ? `${value.slice(0, MAX_STRING_LENGTH)}...[TRUNCATED]` : value;
    case "object":
      break;
    default:
      return value;
  }

  if (value instanceof Date) return value;
  if (value instanceof Error) return clean(value.message, depth + 1, ancestors);
  if (Buffer.isBuffer(value)) return `[Buffer ${value.length} bytes]`;
  if (depth >= MAX_DEPTH || ancestors.has(value)) return undefined;

  ancestors.add(value);
  try {
    if (typeof value.toJSON === "function") {
      const json = value.toJSON();
      if (json !== value) return clean(json, depth + 1, ancestors);
    }

    if (Array.isArray(value)) {
      const items = value
        .slice(0, MAX_ARRAY_ITEMS)
        .map((item) => clean(item, depth + 1, ancestors))
        .filter((item) => item !== undefined);
      return items.length ? items : undefined;
    }

    const out = {};
    for (const [key, child] of Object.entries(value).slice(0, MAX_OBJECT_KEYS)) {
      if (UNSAFE_KEYS.has(key)) continue;
      if (isSensitiveKey(key)) {
        out[key] = "[REDACTED]";
        continue;
      }
      const cleaned = clean(child, depth + 1, ancestors);
      if (cleaned !== undefined) out[key] = cleaned;
    }
    return Object.keys(out).length ? out : undefined;
  } finally {
    ancestors.delete(value);
  }
};

// حفظ السجل (لو فشل بيتسجل في الـ console بس ومبيأثرش على الطلب)
const persist = async (doc) => {
  try {
    await ActivityLog.create(clean(doc) || {});
  } catch (err) {
    console.error("activity log failed:", err.message);
  }
};

const buildRecord = (req, { user, actionKey, action, event, details }) => ({
  ...identifyUser(req, user),
  actor: getActor(req, user),
  ...getAttemptedEmail(req, user),
  action,
  actionKey,
  event,
  method: req.method,
  details: { ...details, ...getClientInfo(req) },
});

// ───────── التسجيل اليدوي ─────────

// نداء صريح من الكنترولر: بيتسجل دايمًا ويمنع الـ auto logger من تسجيله مرة تانية
const logActivity = (req, { user = null, action = null, details = null, event: eventOverride } = {}) => {
  try {
    const actionKey = action || resolveActionKey(req);
    const def = ACTIONS[actionKey];

    if (!def && action) warnOnce(`no ACTIONS entry for explicit action: ${action}`);

    const event = eventOverride || (def && composeEvent(def, req, user));
    if (!event) return;

    req._skipAutoLog = true;
    persist(buildRecord(req, { user, actionKey, action: def?.label || actionKey, event, details }));
  } catch (err) {
    console.error("logActivity failed:", err.message);
  }
};

// ───────── التسجيل التلقائي ─────────

// بيرجّع سجل جاهز للحفظ أو null لو الطلب ميتسجلش.
// نص الحدث بيتبني بعد ما نتأكد إن الطلب هيتسجل (أغلب الطلبات قراءة وبتتجاهل).
const autoLogRecord = (req, status) => {
  const isSuccess = status >= 200 && status < 300;
  const isClientError = status >= 400 && status < 500;
  if (status === 429 || !(isSuccess || isClientError)) return null;

  const actionKey = resolveActionKey(req);
  const def = ACTIONS[actionKey];

  if (!def) {
    if (isSuccess && WRITE_METHODS.has(req.method)) warnOnce(`no ACTIONS entry for: ${actionKey}`);
    return null;
  }

  const record = { user: req.user, actionKey };

  // نجاح: المهم بس (التعديلات)
  if (isSuccess) {
    if (def.important === false) return null;
    return buildRecord(req, { ...record, action: def.label, event: composeEvent(def, req, req.user) });
  }

  // فشل 4xx: اللي عليها audit بس
  if (def.audit !== true) return null;
  return buildRecord(req, {
    ...record,
    action: `${def.label}${MESSAGES.failureActionSuffix}`,
    event: `${MESSAGES.failureEventPrefix}${composeEvent(def, req, req.user)}`,
    details: { statusCode: status },
  });
};

// 2xx بيسجل الأحداث المهمة بس، و4xx بيسجل اللي عليها audit، و429 بيتتجاهل
const activityLogger = (req, res, next) => {
  res.once("finish", () => {
    try {
      if (req._skipAutoLog) return;
      const record = autoLogRecord(req, res.statusCode);
      if (record) persist(record);
    } catch (err) {
      console.error("activityLogger failed:", err.message);
    }
  });
  next();
};

module.exports = { activityLogger, logActivity };