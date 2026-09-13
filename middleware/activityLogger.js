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
  return keys.map((k) => FIELD_LABELS[k] || k).join("، ");
};

const getActor = (req, user) => {
  const u = user || req.user;
  if (u) return u.name || u.fullName || u.username || u.email || "غير معروف";

  const email = getEmail(req);
  return email || "غير معروف (زائر / بدون تسجيل دخول)";
};

const getDateLabel = () => {
  return new Date().toLocaleString("ar-EG", {
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
};

const ACTION_LABELS = {
  register_first: "بدء التسجيل",
  register_verify: "تأكيد البريد الإلكتروني",
  register_complete: "استكمال التسجيل",
  register_resend: "إعادة إرسال رمز التحقق",

  login: "تسجيل دخول",
  logout: "تسجيل خروج",

  password_forgot: "طلب إعادة تعيين كلمة المرور",
  password_reset_verify: "تأكيد رمز إعادة التعيين",
  password_reset: "تغيير كلمة المرور",

  users: "عرض المستخدمين",
  "users_*": "عرض مستخدم",
  "users_*_PUT": "تعديل مستخدم",
  "users_*_DELETE": "حذف مستخدم",

  admin_applicants_POST: "إنشاء حساب مقدم طلب",
  admin_admins_POST: "إنشاء حساب أدمن",
  admin_judgments_POST: "إنشاء حساب حَكَم",
  admin_supervisors_POST: "إنشاء حساب مشرف",

  prizes_POST: "إضافة جائزة",
  "prizes_*_PUT": "تعديل جائزة",
  "prizes_*_DELETE": "حذف جائزة",
  prizes: "عرض الجوائز",
  "prizes_*": "عرض جائزة",
  "prizes_title_*": "بحث عن جائزة",

  categories_POST: "إضافة فئة",
  "categories_*_PUT": "تعديل فئة",
  "categories_*_DELETE": "حذف فئة",
  categories: "عرض الفئات",
  "categories_*": "عرض فئة",
  "categories_type_*": "عرض فئات جائزة",

  // ---- Awards ----
  awards_POST: "إضافة جائزة",
  "awards_*_PUT": "تعديل جائزة",
  "awards_*_status_PATCH": "تحديث حالة جائزة",
  "awards_*_DELETE": "حذف جائزة",
  awards: "عرض الجوائز",
  "awards_*": "عرض جائزة",
  "awards_category_*": "عرض جوائز فئة",
  "awards_type_*": "عرض جوائز نوع",

  // ---- Scientific Publishing ----
  "scientific-publishing_applications_POST": "إنشاء طلب تقديم على جائزة النشر العلمى",
  "scientific-publishing_applications_*_PUT": "تعديل طلب تقديم على جائزة النشر العلمى",
  "scientific-publishing_applications_*_DELETE": "حذف طلب تقديم على جائزة النشر العلمى",
  "scientific-publishing_applications_*": "عرض طلب تقديم على جائزة النشر العلمى",
  "scientific-publishing_applications_my": "عرض طلباتى للتقديم على جائزة النشر العلمى",
  "scientific-publishing_applications_all": "عرض جميع طلبات التقديم على جائزة النشر العلمى",
  "scientific-publishing_applications_user_*": "عرض طلبات تقديم على جائزة النشر العلمى لمستخدم",
  "scientific-publishing_applications_*_judges_PATCH": "تعيين محكمين على طلب تقديم على جائزة النشر العلمى",
  "scientific-publishing_applications_*_journals_*_PATCH": "تحديث حالة بحث فى طلب تقديم على جائزة النشر العلمى",
  "scientific-publishing_applications_*_status_PATCH": "تحديث حالة طلب تقديم على جائزة النشر العلمى",
};

const buildEvent = (actionKey, req) => {
  const email = getEmail(req);
  const title = getTitle(req);
  const fields = getChangedFieldsLabel(req);

  const EVENTS = {
    register_first: () =>
      email ? `طلب تسجيل جديد - ${email}` : `طلب تسجيل جديد`,
    register_verify: () =>
      email ? `تأكيد البريد الإلكتروني - ${email}` : `تأكيد البريد الإلكتروني`,
    register_complete: () =>
      email ? `استكمال بيانات الحساب - ${email}` : `استكمال بيانات الحساب`,
    register_resend: () =>
      email ? `إعادة إرسال رمز التحقق - ${email}` : `إعادة إرسال رمز التحقق`,

    login: () => (email ? `تسجيل دخول - ${email}` : `تسجيل دخول`),
    logout: () => `تسجيل خروج`,

    password_forgot: () =>
      email
        ? `طلب إعادة تعيين كلمة المرور - ${email}`
        : `طلب إعادة تعيين كلمة المرور`,
    password_reset_verify: () =>
      email
        ? `تأكيد رمز إعادة التعيين - ${email}`
        : `تأكيد رمز إعادة التعيين`,
    password_reset: () =>
      email ? `تغيير كلمة المرور - ${email}` : `تغيير كلمة المرور`,

    users: () => `عرض قائمة المستخدمين`,
    "users_*": () => `عرض بيانات مستخدم`,
    "users_*_PUT": () =>
      fields ? `تعديل مستخدم: ${fields}` : `تعديل بيانات مستخدم`,
    "users_*_DELETE": () => `حذف مستخدم`,

    admin_applicants_POST: () =>
      email ? `إنشاء حساب مقدم طلب - ${email}` : `إنشاء حساب مقدم طلب`,
    admin_admins_POST: () =>
      email ? `إنشاء حساب أدمن - ${email}` : `إنشاء حساب أدمن`,
    admin_judgments_POST: () =>
      email ? `إنشاء حساب حَكَم - ${email}` : `إنشاء حساب حَكَم`,
    admin_supervisors_POST: () =>
      email ? `إنشاء حساب مشرف - ${email}` : `إنشاء حساب مشرف`,

    prizes_POST: () => (title ? `إضافة جائزة "${title}"` : `إضافة جائزة`),
    "prizes_*_PUT": () => {
      const base = title ? `تعديل جائزة "${title}"` : `تعديل جائزة`;
      return fields ? `${base}: ${fields}` : base;
    },
    "prizes_*_DELETE": () => `حذف جائزة`,
    prizes: () => `عرض قائمة الجوائز`,
    "prizes_*": () => `عرض جائزة`,
    "prizes_title_*": () => (title ? `بحث عن جائزة - ${title}` : `بحث عن جائزة`),

    categories_POST: () => (title ? `إضافة فئة "${title}"` : `إضافة فئة`),
    "categories_*_PUT": () => {
      const base = title ? `تعديل فئة "${title}"` : `تعديل فئة`;
      return fields ? `${base}: ${fields}` : base;
    },
    "categories_*_DELETE": () => `حذف فئة`,
    categories: () => `عرض قائمة الفئات`,
    "categories_*": () => `عرض فئة`,
    "categories_type_*": () => `عرض فئات جائزة`,

    // ---- Awards ----
    awards_POST: () => (title ? `إضافة جائزة "${title}"` : `إضافة جائزة`),
    "awards_*_PUT": () => {
      const base = title ? `تعديل جائزة "${title}"` : `تعديل جائزة`;
      return fields ? `${base}: ${fields}` : base;
    },
    "awards_*_DELETE": () => `حذف جائزة`,
    awards: () => `عرض قائمة الجوائز`,
    "awards_*": () => `عرض جائزة`,
    "awards_category_*": () => `عرض جوائز فئة`,
    "awards_type_*": () => `عرض جوائز نوع`,

    // ---- Scientific Publishing ----
    "scientific-publishing_applications_POST": () =>
      `إنشاء طلب تقديم على جائزة النشر العلمى جديد`,
    "scientific-publishing_applications_*_PUT": () =>
      fields ? `تعديل طلب تقديم على جائزة النشر العلمى: ${fields}` : `تعديل طلب تقديم على جائزة النشر العلمى`,
    "scientific-publishing_applications_*_DELETE": () =>
      `حذف طلب تقديم على جائزة النشر العلمى`,
    "scientific-publishing_applications_*": () =>
      `عرض طلب تقديم على جائزة النشر العلمى`,
    "scientific-publishing_applications_my": () =>
      `عرض قائمة طلباتى للتقديم على جائزة النشر العلمى`,
    "scientific-publishing_applications_all": () =>
      `عرض جميع طلبات التقديم على جائزة النشر العلمى`,
    "scientific-publishing_applications_user_*": () =>
      `عرض طلبات تقديم على جائزة النشر العلمى لمستخدم معيّن`,
    "scientific-publishing_applications_*_judges_PATCH": () =>
      `تعيين محكمين على طلب تقديم على جائزة النشر العلمى`,
    "scientific-publishing_applications_*_journals_*_PATCH": () =>
      `تحديث حالة بحث فى طلب تقديم على جائزة النشر العلمى`,
    "scientific-publishing_applications_*_status_PATCH": () =>
      `تحديث حالة طلب تقديم على جائزة النشر العلمى`,
  };

  const build = EVENTS[actionKey];
  return build ? build() : null;
};

const getActionKey = (req) => {
  const route = actionFromRoute(req);
  const method = req.method;

  const withMethod = `${route}_${method}`;
  if (buildEvent(withMethod, req)) return withMethod;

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
  const event = eventOverride || buildEvent(actionKey, req);

  if (!event) return;

  persist({
    ...identifyUser(req, user),
    actor: getActor(req, user),
    date: getDateLabel(), 
    action: ACTION_LABELS[actionKey] || actionKey,
    actionKey,
    event,
    method: req.method,
    details,
  });
};

const activityLogger = (req, res, next) => {
  res.on("finish", () => {
    if (req._skipAutoLog) return;

    if (res.statusCode < 200 || res.statusCode >= 300) return;

    const actionKey = getActionKey(req);
    const event = buildEvent(actionKey, req);

    if (!event) return;

    persist({
      ...identifyUser(req, req.user),
      actor: getActor(req), 
      date: getDateLabel(),
      action: ACTION_LABELS[actionKey] || actionKey,
      actionKey,
      event,
      method: req.method,
    });
  });
  next();
};

module.exports = { activityLogger, logActivity };