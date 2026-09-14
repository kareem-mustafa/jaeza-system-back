const ActivityLog = require("../models/global/ActivityLog");

const SENSITIVE_KEYS = new Set([
  "password",
  "newpassword",
  "confirmpassword",
  "otp",
  "token",
  "authorization",
  "nid",
  "phonenumber",
  "resettoken",
]);

const FIELD_LABELS = {
  title: "الاسم",
  name: "الاسم",
  description: "الوصف",
  image: "الصورة",
  images: "الصور",
  price: "السعر",
  startDate: "تاريخ البداية",
  endDate: "تاريخ النهاية",
  status: "الحالة",
  role: "الدور",
  email: "البريد الإلكتروني",
  phone: "رقم الهاتف",
  type: "النوع",
  category: "الفئة",
  order: "الترتيب",
  active: "الحالة (فعّال)",
  // ---- Scientific Publishing ----
  awardId: "الجائزة",
  journalTitle: "عنوان المجلة",
  researchTitle: "عنوان البحث",
  financialDetails: "التفاصيل المالية",
  isPaidByApplicant: "دفع الرسوم",
  internationalResearchEvaluation: "الأبحاث العلمية",
  attachments: "المرفقات",
  addJournals: "بحوث مضافة",
  updateJournals: "بحوث معدّلة",
  deleteJournals: "بحوث محذوفة",
  judgeIds: "المحكمين",
};

// أقصى عدد حقول تتعرض بالاسم قبل ما نلخصها بـ "و X حقول أخرى"
const MAX_VISIBLE_FIELDS = 3;

const actionFromRoute = (req) => {
  const cleanPath = (req.originalUrl || req.path || "")
    .split("?")[0]
    .replace(/^\/api\//, "")
    .replace(/\/+$/, "");

  const parts = cleanPath.split("/").filter(Boolean);
  const paramNames = new Set(["title", "type", "category", "status"]);

  const pattern = parts
    .map((p, i) => {
      if (/^[0-9a-f]{24}$/i.test(p)) return "*";
      if (i > 0 && paramNames.has(parts[i - 1])) return "*";
      return p;
    })
    .join("_");

  return pattern || "unknown";
};

const getEmail = (req) => {
  const body = req.body || {};
  const query = req.query || {};
  const params = req.params || {};
  return body.email || query.email || params.email || req.user?.email || null;
};

const getTitle = (req) => {
  const body = req.body || {};
  const params = req.params || {};
  return body.title || body.name || params.title || null;
};

const getChangedFieldsLabel = (req) => {
  const body = req.body || {};
  const keys = Object.keys(body).filter(
    (k) => !SENSITIVE_KEYS.has(k.toLowerCase()),
  );
  if (!keys.length) return null;

  const labels = keys.map((k) => FIELD_LABELS[k] || k);

  if (labels.length > MAX_VISIBLE_FIELDS) {
    const remaining = labels.length - MAX_VISIBLE_FIELDS;
    return `${labels.slice(0, MAX_VISIBLE_FIELDS).join("، ")} و${remaining} ${
      remaining === 1 ? "حقل آخر" : "حقول أخرى"
    }`;
  }

  return labels.join("، ");
};

const getActor = (req, user) => {
  const u = user || req.user;
  if (u) {
    const name = (u.name || u.fullName || u.username || u.email || "").trim();
    return name || "غير معروف";
  }

  const email = getEmail(req);
  return email || "غير معروف (زائر / بدون تسجيل دخول)";
};

// ---------------------------------------------------------------------------
// تعريف موحّد لكل Action: (label + event) في مكان واحد بدل خريطتين منفصلتين
// عشان أي route جديد يتضاف/يتعدل مرة واحدة بس
// ---------------------------------------------------------------------------
const ACTIONS = {
  register_first: {
    label: "بدء التسجيل",
    event: (ctx) => (ctx.email ? `طلب تسجيل جديد - ${ctx.email}` : `طلب تسجيل جديد`),
  },
  register_verify: {
    label: "تأكيد البريد الإلكتروني",
    event: (ctx) =>
      ctx.email ? `تأكيد البريد الإلكتروني - ${ctx.email}` : `تأكيد البريد الإلكتروني`,
  },
  register_complete: {
    label: "استكمال التسجيل",
    event: (ctx) =>
      ctx.email ? `استكمال بيانات الحساب - ${ctx.email}` : `استكمال بيانات الحساب`,
  },
  register_resend: {
    label: "إعادة إرسال رمز التحقق",
    event: (ctx) =>
      ctx.email ? `إعادة إرسال رمز التحقق - ${ctx.email}` : `إعادة إرسال رمز التحقق`,
  },

  login: {
    label: "تسجيل دخول",
    event: (ctx) => (ctx.email ? `تسجيل دخول - ${ctx.email}` : `تسجيل دخول`),
  },
  logout: {
    label: "تسجيل خروج",
    event: () => `تسجيل خروج`,
  },

  password_forgot: {
    label: "طلب إعادة تعيين كلمة المرور",
    event: (ctx) =>
      ctx.email
        ? `طلب إعادة تعيين كلمة المرور - ${ctx.email}`
        : `طلب إعادة تعيين كلمة المرور`,
  },
  password_reset_verify: {
    label: "تأكيد رمز إعادة التعيين",
    event: (ctx) =>
      ctx.email ? `تأكيد رمز إعادة التعيين - ${ctx.email}` : `تأكيد رمز إعادة التعيين`,
  },
  password_reset: {
    label: "تغيير كلمة المرور",
    event: (ctx) => (ctx.email ? `تغيير كلمة المرور - ${ctx.email}` : `تغيير كلمة المرور`),
  },

  users: {
    label: "عرض المستخدمين",
    event: () => `عرض قائمة المستخدمين`,
  },
  "users_*": {
    label: "عرض مستخدم",
    event: () => `عرض بيانات مستخدم`,
  },
  "users_*_PUT": {
    label: "تعديل مستخدم",
    event: (ctx) => (ctx.fields ? `تعديل مستخدم: ${ctx.fields}` : `تعديل بيانات مستخدم`),
  },
  "users_*_DELETE": {
    label: "حذف مستخدم",
    event: () => `حذف مستخدم`,
  },

  admin_applicants_POST: {
    label: "إنشاء حساب مقدم طلب",
    event: (ctx) =>
      ctx.email ? `إنشاء حساب مقدم طلب - ${ctx.email}` : `إنشاء حساب مقدم طلب`,
  },
  admin_admins_POST: {
    label: "إنشاء حساب أدمن",
    event: (ctx) => (ctx.email ? `إنشاء حساب أدمن - ${ctx.email}` : `إنشاء حساب أدمن`),
  },
  admin_judgments_POST: {
    label: "إنشاء حساب حَكَم",
    event: (ctx) => (ctx.email ? `إنشاء حساب حَكَم - ${ctx.email}` : `إنشاء حساب حَكَم`),
  },
  admin_supervisors_POST: {
    label: "إنشاء حساب مشرف",
    event: (ctx) => (ctx.email ? `إنشاء حساب مشرف - ${ctx.email}` : `إنشاء حساب مشرف`),
  },

  prizes_POST: {
    label: "إضافة جائزة",
    event: (ctx) => (ctx.title ? `إضافة جائزة "${ctx.title}"` : `إضافة جائزة`),
  },
  "prizes_*_PUT": {
    label: "تعديل جائزة",
    event: (ctx) => {
      const base = ctx.title ? `تعديل جائزة "${ctx.title}"` : `تعديل جائزة`;
      return ctx.fields ? `${base}: ${ctx.fields}` : base;
    },
  },
  "prizes_*_DELETE": {
    label: "حذف جائزة",
    event: () => `حذف جائزة`,
  },
  prizes: {
    label: "عرض الجوائز",
    event: () => `عرض قائمة الجوائز`,
  },
  "prizes_*": {
    label: "عرض جائزة",
    event: () => `عرض جائزة`,
  },
  "prizes_title_*": {
    label: "بحث عن جائزة",
    event: (ctx) => (ctx.title ? `بحث عن جائزة - ${ctx.title}` : `بحث عن جائزة`),
  },

  categories_POST: {
    label: "إضافة فئة",
    event: (ctx) => (ctx.title ? `إضافة فئة "${ctx.title}"` : `إضافة فئة`),
  },
  "categories_*_PUT": {
    label: "تعديل فئة",
    event: (ctx) => {
      const base = ctx.title ? `تعديل فئة "${ctx.title}"` : `تعديل فئة`;
      return ctx.fields ? `${base}: ${ctx.fields}` : base;
    },
  },
  "categories_*_DELETE": {
    label: "حذف فئة",
    event: () => `حذف فئة`,
  },
  categories: {
    label: "عرض الفئات",
    event: () => `عرض قائمة الفئات`,
  },
  "categories_*": {
    label: "عرض فئة",
    event: () => `عرض فئة`,
  },
  "categories_type_*": {
    label: "عرض فئات جائزة",
    event: () => `عرض فئات جائزة`,
  },

  // ---- Awards ----
  awards_POST: {
    label: "إضافة جائزة",
    event: (ctx) => (ctx.title ? `إضافة جائزة "${ctx.title}"` : `إضافة جائزة`),
  },
  "awards_*_PUT": {
    label: "تعديل جائزة",
    event: (ctx) => {
      const base = ctx.title ? `تعديل جائزة "${ctx.title}"` : `تعديل جائزة`;
      return ctx.fields ? `${base}: ${ctx.fields}` : base;
    },
  },
  "awards_*_status_PATCH": {
    label: "تحديث حالة جائزة",
    event: () => `تحديث حالة جائزة`,
  },
  "awards_*_DELETE": {
    label: "حذف جائزة",
    event: () => `حذف جائزة`,
  },
  awards: {
    label: "عرض الجوائز",
    event: () => `عرض قائمة الجوائز`,
  },
  "awards_*": {
    label: "عرض جائزة",
    event: () => `عرض جائزة`,
  },
  "awards_category_*": {
    label: "عرض جوائز فئة",
    event: () => `عرض جوائز فئة`,
  },
  "awards_type_*": {
    label: "عرض جوائز نوع",
    event: () => `عرض جوائز نوع`,
  },

  // ---- Scientific Publishing ----
  "scientific-publishing_applications_POST": {
    label: "إنشاء طلب تقديم على جائزة النشر العلمى",
    event: () => `إنشاء طلب تقديم على جائزة النشر العلمى جديد`,
  },
  "scientific-publishing_applications_*_PUT": {
    label: "تعديل طلب تقديم على جائزة النشر العلمى",
    event: (ctx) =>
      ctx.fields
        ? `تعديل طلب تقديم على جائزة النشر العلمى: ${ctx.fields}`
        : `تعديل طلب تقديم على جائزة النشر العلمى`,
  },
  "scientific-publishing_applications_*_DELETE": {
    label: "حذف طلب تقديم على جائزة النشر العلمى",
    event: () => `حذف طلب تقديم على جائزة النشر العلمى`,
  },
  "scientific-publishing_applications_*": {
    label: "عرض طلب تقديم على جائزة النشر العلمى",
    event: () => `عرض طلب تقديم على جائزة النشر العلمى`,
  },
  "scientific-publishing_applications_my": {
    label: "عرض طلباتى للتقديم على جائزة النشر العلمى",
    event: () => `عرض قائمة طلباتى للتقديم على جائزة النشر العلمى`,
  },
  "scientific-publishing_applications_all": {
    label: "عرض جميع طلبات التقديم على جائزة النشر العلمى",
    event: () => `عرض جميع طلبات التقديم على جائزة النشر العلمى`,
  },
  "scientific-publishing_applications_user_*": {
    label: "عرض طلبات تقديم على جائزة النشر العلمى لمستخدم",
    event: () => `عرض طلبات تقديم على جائزة النشر العلمى لمستخدم معيّن`,
  },
  "scientific-publishing_applications_*_judges_PATCH": {
    label: "تعيين محكمين على طلب تقديم على جائزة النشر العلمى",
    event: () => `تعيين محكمين على طلب تقديم على جائزة النشر العلمى`,
  },
  "scientific-publishing_applications_*_journals_*_PATCH": {
    label: "تحديث حالة بحث فى طلب تقديم على جائزة النشر العلمى",
    event: () => `تحديث حالة بحث فى طلب تقديم على جائزة النشر العلمى`,
  },
  "scientific-publishing_applications_*_status_PATCH": {
    label: "تحديث حالة طلب تقديم على جائزة النشر العلمى",
    event: () => `تحديث حالة طلب تقديم على جائزة النشر العلمى`,
  },
};

const buildLogEntry = (actionKey, req) => {
  const def = ACTIONS[actionKey];
  if (!def) return null;

  const ctx = {
    email: getEmail(req),
    title: getTitle(req),
    fields: getChangedFieldsLabel(req),
  };

  return { action: def.label, event: def.event(ctx) };
};

const getActionKey = (req) => {
  const route = actionFromRoute(req);
  const method = req.method;

  const withMethod = `${route}_${method}`;
  if (ACTIONS[withMethod]) return withMethod;

  return route;
};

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
    if (
      typeof value.toJSON === "function" ||
      value.constructor?.name !== "Object"
    ) {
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
    return value.length > 500
      ? value.slice(0, 500) + "...[TRUNCATED]"
      : value;
  }

  return value;
};

const persist = (doc) => {
  const cleaned = clean(doc) || {};
  ActivityLog.create(cleaned).catch((err) =>
    console.error("activity log failed:", err.message),
  );
};

const identifyUser = (req, user) => {
  const u = user || req.user;
  if (!u) return {};

  return {
    userId: u._id || u.id,
    email: u.email,
    role: u.role,
  };
};

const logActivity = (
  req,
  { user = null, action = null, details = null, event: eventOverride } = {},
) => {
  req._skipAutoLog = true;

  const actionKey = action || getActionKey(req);
  const entry = buildLogEntry(actionKey, req);

  const finalEvent = eventOverride || entry?.event;
  if (!finalEvent) return;

  persist({
    ...identifyUser(req, user),
    actor: getActor(req, user),
    action: entry?.action || actionKey,
    actionKey,
    event: finalEvent,
    method: req.method,
    details,
  });
};

const activityLogger = (req, res, next) => {
  res.on("finish", () => {
    if (req._skipAutoLog) return;

    if (res.statusCode < 200 || res.statusCode >= 300) return;

    const actionKey = getActionKey(req);
    const entry = buildLogEntry(actionKey, req);

    if (!entry) return;

    persist({
      ...identifyUser(req, req.user),
      actor: getActor(req),
      action: entry.action,
      actionKey,
      event: entry.event,
      method: req.method,
    });
  });
  next();
};

module.exports = { activityLogger, logActivity };