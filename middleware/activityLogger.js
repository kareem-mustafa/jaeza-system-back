"use strict";

const ActivityLog = require("../models/global/ActivityLog");

/* ------------------------------------------------------------------ */
/* Config                                                               */
/* ------------------------------------------------------------------ */

// أقصى عدد حقول تتعرض بالاسم قبل ما نلخصها بـ "و X حقول أخرى"
const MAX_VISIBLE_FIELDS = 3;

// حدود التنضيف قبل الحفظ
const MAX_ARRAY_ITEMS = 20;
const MAX_OBJECT_KEYS = 30;
const MAX_STRING_LENGTH = 500;
const MAX_DEPTH = 5;

const GUEST_ACTOR = "زائر (بدون تسجيل دخول)";
const UNKNOWN_ACTOR = "غير معروف";

const READ_METHODS = new Set(["GET", "HEAD"]);
const WRITE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

// بدل قايمة حرفية: بنطبّع اسم الحقل (lowercase + شيل أي رموز) وبعدين نطابق
// بـ pattern، عشان نمسك كمان currentPassword / refreshToken / national_id ...
// (otp بس لو بداية أو نهاية الاسم عشان ميمسكش كلمات زي footprint)
const SENSITIVE_PATTERN =
  /password|passwd|secret|token|authorization|cookie|apikey|nationalid|phone|^nid|nid$|^otp|otp$/;

const normalizeKey = (key) => String(key).toLowerCase().replace(/[^a-z0-9]/g, "");
const isSensitiveKey = (key) => SENSITIVE_PATTERN.test(normalizeKey(key));

// null-prototype عشان مفتاح جاي من المستخدم زي "constructor" أو "toString"
// ميرجّعش حاجة من Object.prototype
const dict = (obj) => Object.assign(Object.create(null), obj);

const FIELD_LABELS = dict({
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
});

/* ------------------------------------------------------------------ */
/* Small helpers                                                        */
/* ------------------------------------------------------------------ */

const isPlainObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

// أول قيمة نصية غير فاضية (بيتجاهل objects/arrays اللي ممكن تيجي من body)
const firstString = (...values) => {
  for (const v of values) {
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  return null;
};

/* ------------------------------------------------------------------ */
/* Request helpers                                                      */
/* ------------------------------------------------------------------ */

const toKey = (parts) => parts.filter(Boolean).join("_");

const splitPath = (path) =>
  String(path)
    .split("?")[0]
    .replace(/^\/api\//, "")
    .replace(/\/+$/, "")
    .split("/")
    .filter(Boolean);

// الأفضل: نبني الـ key من تعريف الـ route نفسه (/awards/:id/status)
// فمش محتاجين نخمّن إيه الـ id — شغّال مع ObjectId أو UUID أو رقم.
const patternFromRoute = (req) => {
  const routePath = req.route?.path;
  if (typeof routePath !== "string") return null;

  const parts = splitPath(`${req.baseUrl || ""}${routePath}`).map((p) =>
    p.startsWith(":") ? "*" : p,
  );
  return toKey(parts) || null;
};

// Fallback: لو مفيش req.route (مثلاً middleware اتنده قبل الـ router)
const patternFromUrl = (req) => {
  const parts = splitPath(req.originalUrl || req.path || "");
  const paramNames = new Set(["title", "type", "category", "status"]);

  return toKey(
    parts.map((p, i) => {
      if (/^[0-9a-f]{24}$/i.test(p)) return "*";
      if (i > 0 && paramNames.has(parts[i - 1])) return "*";
      return p;
    }),
  );
};

const actionFromRoute = (req) =>
  patternFromRoute(req) || patternFromUrl(req) || "unknown";

const getEmail = (req) =>
  firstString(
    req.body?.email,
    req.query?.email,
    req.params?.email,
    req.user?.email,
  );

const getTitle = (req) =>
  firstString(req.body?.title, req.body?.name, req.params?.title);

const getChangedFieldsLabel = (req) => {
  if (!isPlainObject(req.body)) return null;

  const keys = Object.keys(req.body).filter((k) => !isSensitiveKey(k));
  if (!keys.length) return null;

  const labels = keys.map((k) => FIELD_LABELS[k] ?? k);

  if (labels.length > MAX_VISIBLE_FIELDS) {
    const remaining = labels.length - MAX_VISIBLE_FIELDS;
    return `${labels.slice(0, MAX_VISIBLE_FIELDS).join("، ")} و${remaining} ${
      remaining === 1 ? "حقل آخر" : "حقول أخرى"
    }`;
  }

  return labels.join("، ");
};

// الـ actor بييجي من الـ req.user بس. الإيميل اللي بيتبعت في الـ body
// مش موثوق (أي حد يقدر يكتب إيميل حد تاني)، فبنسجله في attemptedEmail
// كحقل منفصل بدل ما نعرضه كهوية.
const getActor = (req, user) => {
  const u = user || req.user;
  if (!u) return GUEST_ACTOR;
  return firstString(u.name, u.fullName, u.email) ?? UNKNOWN_ACTOR;
};

const getAttemptedEmail = (req, user) => {
  if (user || req.user) return {};
  const email = getEmail(req);
  return email ? { attemptedEmail: email } : {};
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

/* ------------------------------------------------------------------ */
/* Action builders                                                      */
/*                                                                      */
/* بدل ما نكرر نفس الـ object 60 مرة، كل Action بيتعرّف بـ helper:       */
/*   view(...)     → عرض/استعراض  (important: false)                    */
/*   mutation(...) → حدث فعلي مهم (important: true)                      */
/* ------------------------------------------------------------------ */

const toEvent = (event) => (typeof event === "function" ? event : () => event);

const titledEvent = (base, ctx) => (ctx.title ? `${base} "${ctx.title}"` : base);
const withFields = (base, ctx) => (ctx.fields ? `${base}: ${ctx.fields}` : base);
const withEmail = (base) => (ctx) => (ctx.email ? `${base} - ${ctx.email}` : base);

const view = (label, event = label) => ({
  label,
  event: toEvent(event),
  important: false,
});

const mutation = (label, event = label) => ({
  label,
  event: toEvent(event),
  important: true,
});

/**
 * CRUD كامل لمورد واحد: list / get / add / update / delete
 * aliasSuffix: لو اتحدد بيضيف addX / updateX / deleteX
 * (بتتستخدم بس عن طريق logActivity(req, { action }) — مش بتتطابق مع routes)
 */
const crudActions = ({ key, noun, plural, aliasSuffix }) => {
  const add = mutation(`إضافة ${noun}`, (ctx) => titledEvent(`إضافة ${noun}`, ctx));
  const update = mutation(`تعديل ${noun}`, (ctx) =>
    withFields(titledEvent(`تعديل ${noun}`, ctx), ctx),
  );
  const remove = mutation(`حذف ${noun}`);

  const actions = {
    [key]: view(`عرض ${plural}`, `عرض قائمة ${plural}`),
    [`${key}_*`]: view(`عرض ${noun}`),
    [`${key}_POST`]: add,
    [`${key}_*_PUT`]: update,
    [`${key}_*_DELETE`]: remove,
  };

  if (aliasSuffix) {
    actions[`add${aliasSuffix}`] = add;
    actions[`update${aliasSuffix}`] = update;
    actions[`delete${aliasSuffix}`] = remove;
  }

  return actions;
};

/* ------------------------------------------------------------------ */
/* Actions map                                                          */
/*                                                                      */
/* الـ key = نمط الـ route (الـ id بيتحوّل لـ *) + _METHOD للتعديل/الحذف.   */
/*                                                                      */
/* important: true  → حدث فعلي مهم (تسجيل دخول/إنشاء/تعديل/حذف/تغيير     */
/*                     حالة...) وده اللي بيتسجل تلقائيًا في activityLogger */
/* important: false → مجرد عرض/استعراض بيانات (list/get) — مش بيتسجل       */
/*                     تلقائيًا عشان ميغرقش اللوج المهم في ضوضاء            */
/* ------------------------------------------------------------------ */

const AUTH_ACTIONS = {
  register_first: mutation("بدء التسجيل", withEmail("طلب تسجيل جديد")),
  register_verify: mutation("تأكيد البريد الإلكتروني", withEmail("تأكيد البريد الإلكتروني")),
  register_complete: mutation("استكمال التسجيل", withEmail("استكمال بيانات الحساب")),
  register_resend: mutation("إعادة إرسال رمز التحقق", withEmail("إعادة إرسال رمز التحقق")),
  login: mutation("تسجيل دخول", withEmail("تسجيل دخول")),
  logout: mutation("تسجيل خروج"),
  password_forgot: mutation(
    "طلب إعادة تعيين كلمة المرور",
    withEmail("طلب إعادة تعيين كلمة المرور"),
  ),
  password_reset_verify: mutation(
    "تأكيد رمز إعادة التعيين",
    withEmail("تأكيد رمز إعادة التعيين"),
  ),
  password_reset: mutation("تغيير كلمة المرور", withEmail("تغيير كلمة المرور")),
};

const USER_ACTIONS = {
  users: view("عرض المستخدمين", "عرض قائمة المستخدمين"),
  "users_*": view("عرض مستخدم", "عرض بيانات مستخدم"),
  "users_*_PUT": mutation("تعديل مستخدم", (ctx) => withFields("تعديل بيانات مستخدم", ctx)),
  "users_*_DELETE": mutation("حذف مستخدم"),
  delete_user: mutation("حذف مستخدم"),
};

const ACCOUNT_TYPES = {
  applicants: "مقدم طلب",
  admins: "أدمن",
  judgments: "حَكَم",
  supervisors: "مشرف",
};

const ADMIN_ACCOUNT_ACTIONS = Object.fromEntries(
  Object.entries(ACCOUNT_TYPES).map(([path, noun]) => [
    `admin_${path}_POST`,
    mutation(`إنشاء حساب ${noun}`, withEmail(`إنشاء حساب ${noun}`)),
  ]),
);

const PRIZE_ACTIONS = {
  ...crudActions({ key: "prizes", noun: "جائزة", plural: "الجوائز", aliasSuffix: "Prize" }),
  "prizes_title_*": view("بحث عن جائزة", (ctx) =>
    ctx.title ? `بحث عن جائزة - ${ctx.title}` : `بحث عن جائزة`,
  ),
};

const CATEGORY_ACTIONS = {
  ...crudActions({ key: "categories", noun: "فئة", plural: "الفئات", aliasSuffix: "Category" }),
  "categories_type_*": view("عرض فئات جائزة"),
};

const AWARD_ACTIONS = {
  ...crudActions({ key: "awards", noun: "جائزة", plural: "الجوائز" }),
  "awards_*_status_PATCH": mutation("تحديث حالة جائزة"),
  "awards_category_*": view("عرض جوائز فئة"),
  "awards_type_*": view("عرض جوائز نوع"),
};

const COLLEGE_ACTIONS = {
  ...crudActions({ key: "colleges", noun: "كلية", plural: "الكليات", aliasSuffix: "College" }),
  "colleges_with-departments": view("عرض الكليات وأقسامها"),
  "colleges_*_departments": view("عرض أقسام كلية"),
};

const DEPARTMENT_ACTIONS = crudActions({
  key: "departments",
  noun: "قسم",
  plural: "الأقسام",
  aliasSuffix: "Department",
});

const SP = "scientific-publishing_applications";
const SP_NOUN = "طلب تقديم على جائزة النشر العلمى";

const SCIENTIFIC_PUBLISHING_ACTIONS = {
  [`${SP}_POST`]: mutation(`إنشاء ${SP_NOUN}`, `إنشاء ${SP_NOUN} جديد`),
  [`${SP}_*_PUT`]: mutation(`تعديل ${SP_NOUN}`, (ctx) =>
    withFields(`تعديل ${SP_NOUN}`, ctx),
  ),
  [`${SP}_*_DELETE`]: mutation(`حذف ${SP_NOUN}`),
  [`${SP}_*_judges_PATCH`]: mutation(`تعيين محكمين على ${SP_NOUN}`),
  [`${SP}_*_journals_*_PATCH`]: mutation(`تحديث حالة بحث فى ${SP_NOUN}`),
  [`${SP}_*_status_PATCH`]: mutation(`تحديث حالة ${SP_NOUN}`),
  [`${SP}_*`]: view(`عرض ${SP_NOUN}`),
  [`${SP}_my`]: view(
    "عرض طلباتى للتقديم على جائزة النشر العلمى",
    "عرض قائمة طلباتى للتقديم على جائزة النشر العلمى",
  ),
  [`${SP}_all`]: view("عرض جميع طلبات التقديم على جائزة النشر العلمى"),
  [`${SP}_user_*`]: view(
    `عرض طلبات تقديم على جائزة النشر العلمى لمستخدم`,
    `عرض طلبات تقديم على جائزة النشر العلمى لمستخدم معيّن`,
  ),
};

const ACTIONS = Object.freeze(
  dict({
    ...AUTH_ACTIONS,
    ...USER_ACTIONS,
    ...ADMIN_ACCOUNT_ACTIONS,
    ...PRIZE_ACTIONS,
    ...CATEGORY_ACTIONS,
    ...AWARD_ACTIONS,
    ...COLLEGE_ACTIONS,
    ...DEPARTMENT_ACTIONS,
    ...SCIENTIFIC_PUBLISHING_ACTIONS,
  }),
);

/* ------------------------------------------------------------------ */
/* Core logic                                                           */
/* ------------------------------------------------------------------ */

const buildLogEntry = (actionKey, req) => {
  const def = ACTIONS[actionKey];
  if (!def) return null;

  const ctx = {
    email: getEmail(req),
    title: getTitle(req),
    fields: getChangedFieldsLabel(req),
  };

  return {
    action: def.label,
    event: def.event(ctx),
    important: def.important !== false,
  };
};

const getActionKey = (req) => {
  const route = actionFromRoute(req);
  const withMethod = `${route}_${req.method}`;

  if (ACTIONS[withMethod]) return withMethod;
  if (READ_METHODS.has(req.method)) return route;

  // POST/PUT/PATCH/DELETE: نقبل الـ key من غير method بس لو حدث "مهم"
  // (زي login / logout). غير كده request كتابة كان ممكن يتصنّف غلط كـ "عرض"
  // ويتتجاهل من غير أي تحذير — دلوقتي بيطلع تحذير في الـ dev.
  return ACTIONS[route]?.important ? route : withMethod;
};

/**
 * يشيل null/فاضي، يخفي الحقول الحساسة، ويقص النصوص والمصفوفات الكبيرة.
 * محمي من الـ circular references ومن العمق الزيادة.
 */
const clean = (value, depth = 0, ancestors = new WeakSet()) => {
  if (value === null || value === undefined) return undefined;

  switch (typeof value) {
    case "function":
    case "symbol":
      return undefined;
    case "bigint":
      return value.toString();
    case "string": {
      if (value.trim() === "") return undefined;
      return value.length > MAX_STRING_LENGTH
        ? `${value.slice(0, MAX_STRING_LENGTH)}...[TRUNCATED]`
        : value;
    }
    case "object":
      break;
    default:
      return value; // number / boolean
  }

  if (value instanceof Date) return value;
  if (depth >= MAX_DEPTH || ancestors.has(value)) return undefined;

  ancestors.add(value);
  try {
    // Mongoose documents / ObjectId / Buffer / أي object عنده toJSON:
    // نحوّله لـ plain الأول عشان الـ redaction يشتغل عليه كمان.
    if (typeof value.toJSON === "function") {
      const json = value.toJSON();
      if (json !== value) return clean(json, depth + 1, ancestors);
    }

    if (Array.isArray(value)) {
      const arr = value
        .slice(0, MAX_ARRAY_ITEMS)
        .map((item) => clean(item, depth + 1, ancestors))
        .filter((item) => item !== undefined);
      return arr.length ? arr : undefined;
    }

    const out = {};
    for (const [k, v] of Object.entries(value).slice(0, MAX_OBJECT_KEYS)) {
      if (isSensitiveKey(k)) {
        out[k] = "[REDACTED]";
        continue;
      }
      const cleaned = clean(v, depth + 1, ancestors);
      if (cleaned !== undefined) out[k] = cleaned;
    }
    return Object.keys(out).length ? out : undefined;
  } finally {
    ancestors.delete(value);
  }
};

// fire-and-forget: عمره ما بيرمي error (ولا حتى sync) ولا بيعطّل الـ request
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
  details,
});

// نداء صريح من جوه الكنترولر (مثلاً بعد register/login) — بيتسجل دايمًا
// لأن المطور قرر بنفسه إنه حدث يستاهل يتسجل، بغض النظر عن important
const logActivity = (
  req,
  { user = null, action = null, details = null, event: eventOverride } = {},
) => {
  const actionKey = action || getActionKey(req);
  const entry = buildLogEntry(actionKey, req);

  const finalEvent = eventOverride || entry?.event;
  if (!finalEvent) return;

  // بنعلّم الـ request إنه اتسجل يدويًا بعد ما نتأكد إن فيه event فعلًا،
  // عشان لو رجعنا بدري الـ auto logger يفضل شغال.
  req._skipAutoLog = true;

  persist(
    buildRecord(req, {
      user,
      actionKey,
      action: entry?.action || actionKey,
      event: finalEvent,
      details,
    }),
  );
};

// تحذير الـ route غير المعرّف بيطلع مرة واحدة لكل key بدل ما يغرق الكونسول
const warnedKeys = new Set();

const warnUnmapped = (actionKey, method) => {
  if (process.env.NODE_ENV === "production") return;
  if (!WRITE_METHODS.has(method) || warnedKeys.has(actionKey)) return;
  warnedKeys.add(actionKey);
  console.warn(`[activityLogger] no ACTIONS entry for: ${actionKey}`);
};

// اللوجر التلقائي: بيتسجل بس على الأحداث المهمة (important !== false) عشان
// عمليات العرض/الاستعراض العادية ميغرقوش اللوج المهم. أي route تعديل/حذف
// جديد لسه مش متعرّف في ACTIONS هيطلع تحذير في الكونسول (غير الـproduction)
// عشان محدش ينسى يضيفه.
const activityLogger = (req, res, next) => {
  res.on("finish", () => {
    try {
      if (req._skipAutoLog) return;
      if (res.statusCode < 200 || res.statusCode >= 300) return;

      const actionKey = getActionKey(req);
      const entry = buildLogEntry(actionKey, req);

      if (!entry) return warnUnmapped(actionKey, req.method);
      if (!entry.important) return;

      persist(
        buildRecord(req, {
          user: req.user,
          actionKey,
          action: entry.action,
          event: entry.event,
        }),
      );
    } catch (err) {
      // الـ logging عمره ما يوقّع الـ process
      console.error("activityLogger failed:", err.message);
    }
  });
  next();
};

module.exports = { activityLogger, logActivity };