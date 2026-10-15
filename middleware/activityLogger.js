// بيسجّل نشاط المستخدمين في ActivityLog: تلقائياً من الـ middleware (حسب الـ route وجدول ACTIONS) أو يدوياً بـ logActivity،
// مع إخفاء البيانات الحساسة وتقصير القيم الكبيرة، وفشل التسجيل مبيأثرش على الطلب.

"use strict";

const ActivityLog = require("../models/global/ActivityLog");

/* ================================================================== */
/* Config                                                               */
/* ================================================================== */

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

/* ================================================================== */
/* Messages                                                             */
/* ================================================================== */

const MESSAGES = {
  failureActionSuffix: " (فشل)",
  failureEventPrefix: "محاولة فاشلة: ",
  fieldsLabel: "الحقول",
  fieldsSeparator: "، ",
};

const formatQuoted = (text) => ` «${text}»`;
const formatEmail = (email) => ` — ${email}`;
const formatFields = (fields) => ` (${MESSAGES.fieldsLabel}: ${fields})`;

// صياغة "حقل آخر / حقلين آخرين / 5 حقول أخرى / 12 حقلاً آخر"
const remainingFieldsLabel = (n) => {
  if (n === 1) return "حقل آخر";
  if (n === 2) return "حقلين آخرين";
  if (n <= 10) return `${n} حقول أخرى`;
  return `${n} حقلاً آخر`;
};

/* ================================================================== */
/* Sensitive data                                                       */
/* ================================================================== */

// بنطبّع اسم الحقل (lowercase + شيل الرموز) وبعدين نطابق بـ pattern، عشان نمسك currentPassword / refreshToken / national_id ...
const SENSITIVE_PATTERN =
  /password|passwd|secret|token|authorization|cookie|apikey|jwt|credential|privatekey|session|cvv|cardnumber|nationalid|phone|^nid|nid$|^otp|otp$|^ssn|ssn$|^iban|iban$/;

const UNSAFE_KEYS = new Set(["__proto__", "constructor", "prototype"]);

const normalizeKey = (key) =>
  String(key)
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
const isSensitiveKey = (key) => SENSITIVE_PATTERN.test(normalizeKey(key));

// object من غير prototype (عشان مفاتيح زي constructor متعملش مشاكل)
const dict = (obj) => Object.assign(Object.create(null), obj);

/* ================================================================== */
/* Field labels                                                         */
/* ================================================================== */

// الأسماء العربية للحقول اللي بتظهر في نص الحدث (أسماء بس، مش قيم)
const FIELD_LABELS = dict({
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
});

/* ================================================================== */
/* Small helpers                                                        */
/* ================================================================== */

const isPlainObject = (v) =>
  v !== null && typeof v === "object" && !Array.isArray(v);

// أول قيمة نصية مش فاضية
const firstString = (...values) => {
  for (const v of values) {
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  return null;
};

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
  if (process.env.NODE_ENV === "production" || warnedMessages.has(message))
    return;
  warnedMessages.add(message);
  console.warn(`[activityLogger] ${message}`);
};

/* ================================================================== */
/* Request helpers                                                      */
/* ================================================================== */

const toKey = (parts) => parts.filter(Boolean).join("_");

// تقسيم المسار لأجزاء بعد شيل /api و/api/v1
const splitPath = (path) =>
  String(path)
    .replace(/^\/?api(?:\/v\d+)?\//, "")
    .replace(/\/+$/, "")
    .split("/")
    .filter(Boolean);

// اسم الـ route من تعريفه في Express (/:id بتتحول لـ *)
const patternFromRoute = (req) => {
  const routePath = req.route?.path;
  if (typeof routePath !== "string") return null;

  const parts = splitPath(`${req.baseUrl || ""}${routePath}`).map((p) =>
    p.startsWith(":") || isIdLike(p) ? "*" : p,
  );
  return toKey(parts) || null;
};

// بديل لو مفيش req.route: بنخمّن من الـ URL نفسه
const patternFromUrl = (req) => {
  const url = String(req.originalUrl || req.path || "").split("?")[0];
  const parts = splitPath(url);
  const paramNames = new Set(["title", "type", "category", "status"]);

  return toKey(
    parts.map((p, i) => {
      if (isIdLike(p)) return "*";
      if (i > 0 && paramNames.has(parts[i - 1])) return "*";
      return p;
    }),
  );
};

const actionFromRoute = (req) =>
  patternFromRoute(req) || patternFromUrl(req) || "unknown";

/*
 * الإيميل اللي بيظهر في الحدث. الأولوية للإيميل المستهدف (body/query/params)
 * قبل إيميل المستخدم الحالي، عشان إنشاء حساب بواسطة أدمن يتسجل بإيميل الحساب
 * الجديد مش إيميل الأدمن.
 */
const getEmail = (req, user) => {
  const email = firstString(
    req.body?.email,
    req.query?.email,
    req.params?.email,
    user?.email,
    req.user?.email,
  );
  return email ? singleLine(email, MAX_EMAIL_LENGTH).toLowerCase() : null;
};

const getTitle = (req) => {
  const title = firstString(req.body?.title, req.body?.name, req.params?.title);
  return title ? singleLine(title, MAX_TITLE_LENGTH) : null;
};

const SAFE_KEY_PATTERN = /^[A-Za-z][A-Za-z0-9_.-]{0,39}$/;

// اسم الحقل للعرض: الاسم العربي، أو الاسم نفسه لو آمن، أو null لو حساس
const fieldLabel = (key) => {
  if (FIELD_LABELS[key]) return FIELD_LABELS[key];
  return !isSensitiveKey(key) && SAFE_KEY_PATTERN.test(key) ? key : null;
};

// نص الحقول المتغيّرة: "الاسم، الوصف، السعر و3 حقول أخرى"
const getChangedFieldsLabel = (req) => {
  if (!isPlainObject(req.body)) return null;

  const labels = [
    ...new Set(Object.keys(req.body).map(fieldLabel).filter(Boolean)),
  ];
  if (!labels.length) return null;

  if (labels.length > MAX_VISIBLE_FIELDS) {
    const remaining = labels.length - MAX_VISIBLE_FIELDS;
    const visible = labels
      .slice(0, MAX_VISIBLE_FIELDS)
      .join(MESSAGES.fieldsSeparator);
    return `${visible} و${remainingFieldsLabel(remaining)}`;
  }

  return labels.join(MESSAGES.fieldsSeparator);
};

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
  if (!u) return {};

  return {
    userId: u._id || u.id,
    email: u.email,
    role: u.role,
  };
};

const getClientInfo = (req) => {
  if (!INCLUDE_CLIENT_INFO) return {};

  const userAgent = firstString(req.headers?.["user-agent"]);
  return {
    ip: typeof req.ip === "string" ? req.ip.replace(/^::ffff:/, "") : undefined,
    userAgent: userAgent
      ? singleLine(userAgent, MAX_USER_AGENT_LENGTH)
      : undefined,
  };
};

/* ================================================================== */
/* Action builders                                                      */
/* ================================================================== */

// view = قراءة (مش بتتسجل تلقائياً)، mutation = تعديل (بتتسجل)
const view = (label, opts = {}) => ({ label, important: false, ...opts });
const mutation = (label, opts = {}) => ({ label, important: true, ...opts });

// بيبني نص الحدث، ويضيف العنوان والحقول والإيميل حسب `uses`
const composeEvent = (def, req, user) => {
  const uses = def.uses ?? [];
  let text = def.event ?? def.label;

  if (uses.includes("title")) {
    const title = getTitle(req);
    if (title) text += formatQuoted(title);
  }
  if (uses.includes("fields")) {
    const fields = getChangedFieldsLabel(req);
    if (fields) text += formatFields(fields);
  }
  if (uses.includes("email")) {
    const email = getEmail(req, user);
    if (email) text += formatEmail(email);
  }

  return text;
};

// مجموعة أفعال CRUD جاهزة لمورد معيّن (عرض / إضافة / تعديل / حذف + أسماء بديلة)
const crudActions = ({ key, noun, plural, alias }) => {
  const add = mutation(`إضافة ${noun}`, { uses: ["title"] });
  const update = mutation(`تعديل ${noun}`, { uses: ["title", "fields"] });
  const remove = mutation(`حذف ${noun}`);

  const actions = {
    [key]: view(`عرض ${plural}`, { event: `عرض قائمة ${plural}` }),
    [`${key}_*`]: view(`عرض ${noun}`),
    [`${key}_POST`]: add,
    [`${key}_*_PUT`]: update,
    [`${key}_*_DELETE`]: remove,
  };

  if (alias) {
    actions[`add${alias}`] = add;
    actions[`update${alias}`] = update;
    actions[`delete${alias}`] = remove;
  }

  return actions;
};

/* ================================================================== */
/* Actions map                                                          */
/* ================================================================== */

// المصادقة (audit: true = المحاولات الفاشلة بتتسجل كمان)
const AUTH_ACTIONS = {
  register_first: mutation("بدء التسجيل", {
    event: "طلب تسجيل جديد",
    uses: ["email"],
    audit: true,
  }),
  register_verify: mutation("تأكيد البريد الإلكتروني", {
    uses: ["email"],
    audit: true,
  }),
  register_complete: mutation("استكمال التسجيل", {
    event: "استكمال بيانات الحساب",
    uses: ["email"],
    audit: true,
  }),
  register_resend: mutation("إعادة إرسال رمز التحقق", {
    uses: ["email"],
    audit: true,
  }),
  login: mutation("تسجيل دخول", { uses: ["email"], audit: true }),
  logout: mutation("تسجيل خروج"),
  password_forgot: mutation("طلب إعادة تعيين كلمة المرور", {
    uses: ["email"],
    audit: true,
  }),
  password_reset_verify: mutation("تأكيد رمز إعادة التعيين", {
    uses: ["email"],
    audit: true,
  }),
  password_reset: mutation("تغيير كلمة المرور", {
    uses: ["email"],
    audit: true,
  }),
};

// إدارة المستخدمين
const USER_ACTIONS = {
  users: view("عرض المستخدمين", { event: "عرض قائمة المستخدمين" }),
  "users_*": view("عرض مستخدم", { event: "عرض بيانات مستخدم" }),
  "users_*_PUT": mutation("تعديل مستخدم", {
    event: "تعديل بيانات مستخدم",
    uses: ["fields"],
  }),
  "users_*_DELETE": mutation("حذف مستخدم"),
  delete_user: mutation("حذف مستخدم"),
  change_user_role: mutation("تغيير دور مستخدم"),
  change_user_status: mutation("تغيير حالة حساب مستخدم"),
};

// إنشاء حسابات بواسطة الأدمن (لكل نوع حساب)
const ACCOUNT_TYPES = {
  applicants: "مقدّم طلب",
  admins: "أدمن",
  judgments: "محكّم",
  supervisors: "رئيس لجنة",
};

const ADMIN_ACCOUNT_ACTIONS = Object.fromEntries(
  Object.entries(ACCOUNT_TYPES).map(([path, noun]) => [
    `admin_${path}_POST`,
    mutation(`إنشاء حساب ${noun}`, { uses: ["email"] }),
  ]),
);

// الجوائز والفئات
const PRIZE_ACTIONS = {
  ...crudActions({
    key: "prizes",
    noun: "جائزة",
    plural: "الجوائز",
    alias: "Prize",
  }),
  "prizes_title_*": view("بحث عن جائزة", { uses: ["title"] }),
};

const CATEGORY_ACTIONS = {
  ...crudActions({
    key: "categories",
    noun: "فئة",
    plural: "الفئات",
    alias: "Category",
  }),
  "categories_type_*": view("عرض الفئات حسب نوع الجائزة"),
};

const AWARD_ACTIONS = {
  ...crudActions({ key: "awards", noun: "جائزة", plural: "الجوائز" }),
  "awards_*_status_PATCH": mutation("تحديث حالة جائزة"),
  "awards_category_*": view("عرض الجوائز حسب الفئة"),
  "awards_type_*": view("عرض الجوائز حسب النوع"),
};

// طلبات جائزة التفوق - القطاع العام (مفاتيحها لازم تطابق مسارات الـ router)
const SUP = "superiority_general_applications";
const SUP_NOUN = "طلب التقديم على جائزة التفوق (القطاع العام)";

const SUPERIORITY_ACTIONS = {
  [`${SUP}_POST`]: mutation(`إنشاء ${SUP_NOUN}`, {
    event: `إنشاء ${SUP_NOUN} جديد`,
  }),
  [`${SUP}_*_PUT`]: mutation(`تعديل ${SUP_NOUN}`, { uses: ["fields"] }),
  [`${SUP}_*_DELETE`]: mutation(`حذف ${SUP_NOUN}`),
  [`${SUP}_*_judges_PATCH`]: mutation(`تعيين المحكّمين على ${SUP_NOUN}`),
  [`${SUP}_*_researches_*_DELETE`]: mutation(`حذف بحث من ${SUP_NOUN}`),
  [`${SUP}_*_researches_*_status_PATCH`]: mutation(
    `تحديث حالة بحث ضمن ${SUP_NOUN}`,
  ),
  [`${SUP}_*_grievance_PATCH`]: mutation(`تظلّم على ${SUP_NOUN}`),
  [`${SUP}_*_status_PATCH`]: mutation(`تحديث حالة ${SUP_NOUN}`),
  [`${SUP}_*_evaluations_POST`]: mutation(`إضافة تقييم على ${SUP_NOUN}`),
  [`${SUP}_*_evaluations_*_PUT`]: mutation(`تعديل تقييم على ${SUP_NOUN}`),
  [`${SUP}_*_evaluations_*_DELETE`]: mutation(`حذف تقييم من ${SUP_NOUN}`),
  [`${SUP}`]: view(`عرض ${SUP_NOUN}`, { event: `عرض ${SUP_NOUN}` }),
  [`${SUP}_*`]: view(`عرض ${SUP_NOUN}`),
};

// الجامعات والكليات والأقسام والمؤلفين
const UNIVERSITY_ACTIONS = {
  ...crudActions({
    key: "universities",
    noun: "جامعة",
    plural: "الجامعات",
    alias: "University",
  }),
  universities_tree: view("عرض الجامعات وكلياتها وأقسامها"),
  "universities_*_colleges": view("عرض كليات جامعة"),
};

const COLLEGE_ACTIONS = {
  ...crudActions({
    key: "colleges",
    noun: "كلية",
    plural: "الكليات",
    alias: "College",
  }),
  "colleges_with-departments": view("عرض الكليات وأقسامها"),
  "colleges_*_departments": view("عرض أقسام كلية"),
};

const DEPARTMENT_ACTIONS = crudActions({
  key: "departments",
  noun: "قسم",
  plural: "الأقسام",
  alias: "Department",
});

const AUTHOR_ACTIONS = crudActions({
  key: "authors",
  noun: "مؤلف",
  plural: "المؤلفون",
  alias: "Author",
});

// طلبات النشر العلمي (مفاتيحها لازم تطابق مسارات الـ router)
const SP = "scientific-publishing_applications";
const SP_NOUN = "طلب التقديم على جائزة النشر العلمي";

const SCIENTIFIC_PUBLISHING_ACTIONS = {
  [`${SP}_POST`]: mutation(`إنشاء ${SP_NOUN}`, {
    event: `إنشاء ${SP_NOUN} جديد`,
  }),
  [`${SP}_*_PUT`]: mutation(`تعديل ${SP_NOUN}`, { uses: ["fields"] }),
  [`${SP}_*_DELETE`]: mutation(`حذف ${SP_NOUN}`),
  [`${SP}_*_judges_PATCH`]: mutation(`تعيين المحكّمين على ${SP_NOUN}`),
  [`${SP}_*_journals_*_status_PATCH`]: mutation(
    `تحديث حالة بحث ضمن ${SP_NOUN}`,
  ),
  [`${SP}_*_journals_*_DELETE`]: mutation(`حذف بحث من ${SP_NOUN}`),
  [`${SP}_*_grievance_PATCH`]: mutation(`تقديم تظلم على ${SP_NOUN}`),
  [`${SP}_*_status_PATCH`]: mutation(`تحديث حالة ${SP_NOUN}`),
  // توليد التقرير بيحفظ ملف وسجل في الداتابيز، فبنعتبره تعديل (بيتسجل رغم إنه GET)
  [`${SP}_*_report`]: mutation(`توليد تقرير ${SP_NOUN}`),
  [`${SP}_*`]: view(`عرض ${SP_NOUN}`),
  [`${SP}_my`]: view("عرض طلباتي للتقديم على جائزة النشر العلمي", {
    event: "عرض قائمة طلباتي للتقديم على جائزة النشر العلمي",
  }),
  [`${SP}_all`]: view("عرض جميع طلبات التقديم على جائزة النشر العلمي"),
  [`${SP}_judge`]: view("عرض الطلبات المعيّنة للمحكّم"),
  [`${SP}_grievance_list`]: view("عرض قائمة التظلمات", {
    event: "عرض قائمة طلبات التظلم",
  }),
  [`${SP}_user_*`]: view("عرض طلبات التقديم على جائزة النشر العلمي لمستخدم", {
    event: "عرض طلبات التقديم على جائزة النشر العلمي لمستخدم معيّن",
  }),
};

// الإشعارات (معظمها view عشان متتسجلش تلقائياً)
const NOTIFICATION_ACTIONS = {
  notifications: view("عرض الإشعارات", { event: "عرض قائمة الإشعارات" }),
  "notifications_unread-count": view("عرض عدد الإشعارات غير المقروءة"),
  "notifications_*_seen_PATCH": view("تعليم إشعار كمقروء"),
  "notifications_mark-all-seen_PATCH": view("تعليم كل الإشعارات كمقروءة"),
  "notifications_register-fcm-token_POST": view("تسجيل جهاز للإشعارات"),
  "notifications_unregister_DELETE": view("إلغاء تسجيل جهاز للإشعارات"),
  "notifications_send-notification-to-user_POST": mutation("إرسال إشعار لمستخدم", {
    uses: ["email"],
  }),
};

// التقارير
const REPORT_ACTIONS = {
  reports: view("عرض التقارير", { event: "عرض قائمة التقارير" }),
  "reports_*": view("عرض تقرير"),
  "reports_judge_*": view("عرض تقارير محكّم"),
  "reports_user_*": view("عرض تقارير مستخدم"),
  "reports_application_*": view("عرض تقارير طلب"),
  "reports_award_*": view("عرض تقارير جائزة"),
  "reports_*_DELETE": mutation("حذف تقرير"),
  "reports_application_*_POST": mutation("رفع التقرير الموقّع"),
  deleteReport: mutation("حذف تقرير"),
  uploadSignedReport: mutation("رفع التقرير الموقّع"),
};

const TEST_NOTIFICATION_ACTIONS = {
  "test-notification_test_POST": view("إرسال إشعار تجريبي"),
};

// دمج كل المجموعات (مع تحذير لو مفتاح اتكرر) وتجميد النتيجة
const mergeActions = (...groups) => {
  const merged = dict();
  for (const group of groups) {
    for (const [key, def] of Object.entries(group)) {
      if (key in merged) warnOnce(`duplicate ACTIONS key: ${key}`);
      merged[key] = def;
    }
  }
  return Object.freeze(merged);
};

const ACTIONS = mergeActions(
  AUTH_ACTIONS,
  USER_ACTIONS,
  ADMIN_ACCOUNT_ACTIONS,
  PRIZE_ACTIONS,
  CATEGORY_ACTIONS,
  AWARD_ACTIONS,
  UNIVERSITY_ACTIONS,
  COLLEGE_ACTIONS,
  DEPARTMENT_ACTIONS,
  AUTHOR_ACTIONS,
  SCIENTIFIC_PUBLISHING_ACTIONS,
  SUPERIORITY_ACTIONS,
  NOTIFICATION_ACTIONS,
  REPORT_ACTIONS,
  TEST_NOTIFICATION_ACTIONS,
);

/* ================================================================== */
/* Core logic                                                           */
/* ================================================================== */

// بيجهّز بيانات السجل (الاسم والنص والأهمية) من تعريف الفعل
const buildLogEntry = (actionKey, req, user) => {
  const def = ACTIONS[actionKey];
  if (!def) return null;

  return {
    action: def.label,
    event: composeEvent(def, req, user),
    important: def.important !== false,
    audit: def.audit === true,
  };
};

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
    ...MOUNT_PREFIXES.filter((p) => route.startsWith(p)).map((p) =>
      route.slice(p.length),
    ),
  ];

  for (const candidate of candidates) {
    const key = matchKey(candidate, req.method);
    if (key) return key;
  }
  return `${route}_${req.method}`;
};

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
    case "string": {
      if (value.trim() === "") return undefined;
      return value.length > MAX_STRING_LENGTH
        ? `${value.slice(0, MAX_STRING_LENGTH)}...[TRUNCATED]`
        : value;
    }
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
      const arr = value
        .slice(0, MAX_ARRAY_ITEMS)
        .map((item) => clean(item, depth + 1, ancestors))
        .filter((item) => item !== undefined);
      return arr.length ? arr : undefined;
    }

    const out = {};
    for (const [k, v] of Object.entries(value).slice(0, MAX_OBJECT_KEYS)) {
      if (UNSAFE_KEYS.has(k)) continue;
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

/* ================================================================== */
/* Public API                                                           */
/* ================================================================== */

// نداء صريح من الكنترولر: بيتسجل دايمًا ويمنع الـ auto logger من تسجيله مرة تانية
const logActivity = (
  req,
  { user = null, action = null, details = null, event: eventOverride } = {},
) => {
  try {
    const actionKey = action || resolveActionKey(req);
    const entry = buildLogEntry(actionKey, req, user);

    if (!entry && action)
      warnOnce(`no ACTIONS entry for explicit action: ${action}`);

    const finalEvent = eventOverride || entry?.event;
    if (!finalEvent) return;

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
  } catch (err) {
    console.error("logActivity failed:", err.message);
  }
};

// اللوجر التلقائي: 2xx بيسجل الأحداث المهمة بس، و4xx بيسجل اللي عليها audit، و429 بيتتجاهل
const activityLogger = (req, res, next) => {
  res.once("finish", () => {
    try {
      if (req._skipAutoLog) return;

      const status = res.statusCode;
      if (status === 429) return;

      const isSuccess = status >= 200 && status < 300;
      const isClientError = status >= 400 && status < 500;
      if (!isSuccess && !isClientError) return;

      const actionKey = resolveActionKey(req);
      const entry = buildLogEntry(actionKey, req, req.user);

      if (!entry) {
        if (isSuccess && WRITE_METHODS.has(req.method)) {
          warnOnce(`no ACTIONS entry for: ${actionKey}`);
        }
        return;
      }

      if (isSuccess) {
        if (!entry.important) return;
        persist(
          buildRecord(req, {
            user: req.user,
            actionKey,
            action: entry.action,
            event: entry.event,
          }),
        );
        return;
      }

      if (!entry.audit) return;
      persist(
        buildRecord(req, {
          user: req.user,
          actionKey,
          action: `${entry.action}${MESSAGES.failureActionSuffix}`,
          event: `${MESSAGES.failureEventPrefix}${entry.event}`,
          details: { statusCode: status },
        }),
      );
    } catch (err) {
      console.error("activityLogger failed:", err.message);
    }
  });
  next();
};

module.exports = { activityLogger, logActivity };