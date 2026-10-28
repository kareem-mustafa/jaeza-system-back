// جدول الأفعال اللي بيستخدمه activityLogger.
//
// المفتاح = اسم الـ route بعد التطبيع: الأجزاء بتتوصل بـ _ والمعرّفات بتتحول لـ *
// ومعاها الـ method لو الـ route نفسه مش كفاية (مثال: users_*_PUT).
//  - view:     قراءة، مبتتسجلش تلقائياً (important: false)
//  - mutation: تعديل، بيتسجل تلقائياً (important: true)
//  - audit:    المحاولات الفاشلة (4xx) بتتسجل كمان
//  - uses:     إيه اللي يتضاف لنص الحدث: ["title" | "fields" | "email"]
//  - event:    نص الحدث لو مختلف عن الاسم (label)
//
// مفاتيح الطلبات لازم تطابق مسارات الـ router بالظبط.

"use strict";

const view = (label, opts = {}) => ({ label, important: false, ...opts });
const mutation = (label, opts = {}) => ({ label, important: true, ...opts });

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

// ───────── المصادقة والمستخدمين ─────────

const AUTH_ACTIONS = {
  register_first: mutation("بدء التسجيل", { event: "طلب تسجيل جديد", uses: ["email"], audit: true }),
  register_verify: mutation("تأكيد البريد الإلكتروني", { uses: ["email"], audit: true }),
  register_complete: mutation("استكمال التسجيل", { event: "استكمال بيانات الحساب", uses: ["email"], audit: true }),
  register_resend: mutation("إعادة إرسال رمز التحقق", { uses: ["email"], audit: true }),
  login: mutation("تسجيل دخول", { uses: ["email"], audit: true }),
  logout: mutation("تسجيل خروج"),
  password_forgot: mutation("طلب إعادة تعيين كلمة المرور", { uses: ["email"], audit: true }),
  password_reset_verify: mutation("تأكيد رمز إعادة التعيين", { uses: ["email"], audit: true }),
  password_reset: mutation("تغيير كلمة المرور", { uses: ["email"], audit: true }),
};

const USER_ACTIONS = {
  users: view("عرض المستخدمين", { event: "عرض قائمة المستخدمين" }),
  "users_*": view("عرض مستخدم", { event: "عرض بيانات مستخدم" }),
  "users_*_PUT": mutation("تعديل مستخدم", { event: "تعديل بيانات مستخدم", uses: ["fields"] }),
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

// ───────── الجوائز والفئات ─────────

const PRIZE_ACTIONS = {
  ...crudActions({ key: "prizes", noun: "جائزة", plural: "الجوائز", alias: "Prize" }),
  "prizes_title_*": view("بحث عن جائزة", { uses: ["title"] }),
};

const CATEGORY_ACTIONS = {
  ...crudActions({ key: "categories", noun: "فئة", plural: "الفئات", alias: "Category" }),
  "categories_type_*": view("عرض الفئات حسب نوع الجائزة"),
};

const AWARD_ACTIONS = {
  ...crudActions({ key: "awards", noun: "جائزة", plural: "الجوائز" }),
  "awards_*_status_PATCH": mutation("تحديث حالة جائزة"),
  "awards_category_*": view("عرض الجوائز حسب الفئة"),
  "awards_type_*": view("عرض الجوائز حسب النوع"),
};

// ───────── الطلبات ─────────

// جائزة التفوق - القطاع العام
const SUP = "superiority_general_applications";
const SUP_NOUN = "طلب التقديم على جائزة التفوق (القطاع العام)";

const SUPERIORITY_ACTIONS = {
  [`${SUP}_POST`]: mutation(`إنشاء ${SUP_NOUN}`, { event: `إنشاء ${SUP_NOUN} جديد` }),
  [`${SUP}_*_PUT`]: mutation(`تعديل ${SUP_NOUN}`, { uses: ["fields"] }),
  [`${SUP}_*_DELETE`]: mutation(`حذف ${SUP_NOUN}`),
  [`${SUP}_*_judges_PATCH`]: mutation(`تعيين المحكّمين على ${SUP_NOUN}`),
  [`${SUP}_*_researches_*_DELETE`]: mutation(`حذف بحث من ${SUP_NOUN}`),
  [`${SUP}_*_researches_*_status_PATCH`]: mutation(`تحديث حالة بحث ضمن ${SUP_NOUN}`),
  [`${SUP}_*_status_PATCH`]: mutation(`تحديث حالة ${SUP_NOUN}`),
  [`${SUP}_*_evaluations_POST`]: mutation(`إضافة تقييم على ${SUP_NOUN}`),
  [`${SUP}_*_evaluations_*_PUT`]: mutation(`تعديل تقييم على ${SUP_NOUN}`),
  [`${SUP}_*_evaluations_*_DELETE`]: mutation(`حذف تقييم من ${SUP_NOUN}`),
  [SUP]: view(`عرض ${SUP_NOUN}`, { event: `عرض ${SUP_NOUN}` }),
  [`${SUP}_*`]: view(`عرض ${SUP_NOUN}`),
};

// جائزة الجامعة التشجيعية - القطاع العام
const ENC = "encouraging_general_applications";
const ENC_NOUN = "طلب التقديم على جائزة الجامعة التشجيعية (القطاع العام)";

const ENCOURAGING_ACTIONS = {
  [`${ENC}_POST`]: mutation(`إنشاء ${ENC_NOUN}`, { event: `إنشاء ${ENC_NOUN} جديد` }),
  [`${ENC}_*_PUT`]: mutation(`تعديل ${ENC_NOUN}`, { uses: ["fields"] }),
  [`${ENC}_*_DELETE`]: mutation(`حذف ${ENC_NOUN}`),
  [`${ENC}_*_judges_PATCH`]: mutation(`تعيين المحكّمين على ${ENC_NOUN}`),
  [`${ENC}_*_researches_*_DELETE`]: mutation(`حذف بحث من ${ENC_NOUN}`),
  [`${ENC}_*_researches_*_status_PATCH`]: mutation(`تحديث حالة بحث ضمن ${ENC_NOUN}`),
  [`${ENC}_*_status_PATCH`]: mutation(`تحديث حالة ${ENC_NOUN}`),
  [`${ENC}_*_evaluations_POST`]: mutation(`إضافة تقييم على ${ENC_NOUN}`),
  [`${ENC}_*_evaluations_*_PUT`]: mutation(`تعديل تقييم على ${ENC_NOUN}`),
  [`${ENC}_*_evaluations_*_DELETE`]: mutation(`حذف تقييم من ${ENC_NOUN}`),
  [ENC]: view(`عرض ${ENC_NOUN}`, { event: `عرض ${ENC_NOUN}` }),
  [`${ENC}_*`]: view(`عرض ${ENC_NOUN}`),
};

// النشر العلمي
const SP = "scientific-publishing_applications";
const SP_NOUN = "طلب التقديم على جائزة النشر العلمي";

const SCIENTIFIC_PUBLISHING_ACTIONS = {
  [`${SP}_POST`]: mutation(`إنشاء ${SP_NOUN}`, { event: `إنشاء ${SP_NOUN} جديد` }),
  [`${SP}_*_PUT`]: mutation(`تعديل ${SP_NOUN}`, { uses: ["fields"] }),
  [`${SP}_*_DELETE`]: mutation(`حذف ${SP_NOUN}`),
  [`${SP}_*_judges_PATCH`]: mutation(`تعيين المحكّمين على ${SP_NOUN}`),
  [`${SP}_*_journals_*_status_PATCH`]: mutation(`تحديث حالة بحث ضمن ${SP_NOUN}`),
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
  [`${SP}_grievance_list`]: view("عرض قائمة التظلمات", { event: "عرض قائمة طلبات التظلم" }),
  [`${SP}_user_*`]: view("عرض طلبات التقديم على جائزة النشر العلمي لمستخدم", {
    event: "عرض طلبات التقديم على جائزة النشر العلمي لمستخدم معيّن",
  }),
};

// ───────── البيانات المرجعية ─────────

const UNIVERSITY_ACTIONS = {
  ...crudActions({ key: "universities", noun: "جامعة", plural: "الجامعات", alias: "University" }),
  universities_tree: view("عرض الجامعات وكلياتها وأقسامها"),
  "universities_*_colleges": view("عرض كليات جامعة"),
};

const COLLEGE_ACTIONS = {
  ...crudActions({ key: "colleges", noun: "كلية", plural: "الكليات", alias: "College" }),
  "colleges_with-departments": view("عرض الكليات وأقسامها"),
  "colleges_*_departments": view("عرض أقسام كلية"),
};

const DEPARTMENT_ACTIONS = crudActions({ key: "departments", noun: "قسم", plural: "الأقسام", alias: "Department" });
const AUTHOR_ACTIONS = crudActions({ key: "authors", noun: "مؤلف", plural: "المؤلفون", alias: "Author" });

// ───────── الإشعارات والتقارير ─────────

// معظم الإشعارات view عشان متتسجلش تلقائياً
const NOTIFICATION_ACTIONS = {
  notifications: view("عرض الإشعارات", { event: "عرض قائمة الإشعارات" }),
  "notifications_unread-count": view("عرض عدد الإشعارات غير المقروءة"),
  "notifications_*_seen_PATCH": view("تعليم إشعار كمقروء"),
  "notifications_mark-all-seen_PATCH": view("تعليم كل الإشعارات كمقروءة"),
  "notifications_register-fcm-token_POST": view("تسجيل جهاز للإشعارات"),
  notifications_unregister_DELETE: view("إلغاء تسجيل جهاز للإشعارات"),
  "notifications_send-notification-to-user_POST": mutation("إرسال إشعار لمستخدم", { uses: ["email"] }),
};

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

// ───────── الدمج ─────────

// بيدمج المجموعات في object مجمّد من غير prototype، ويرجّع المفاتيح المكررة (المتأخر بيغلب)
const mergeActions = (...groups) => {
  const actions = Object.create(null);
  const duplicates = [];

  for (const group of groups) {
    for (const [key, def] of Object.entries(group)) {
      if (key in actions) duplicates.push(key);
      actions[key] = def;
    }
  }
  return { actions: Object.freeze(actions), duplicates };
};

const { actions: ACTIONS, duplicates: DUPLICATE_KEYS } = mergeActions(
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
  ENCOURAGING_ACTIONS,
  NOTIFICATION_ACTIONS,
  REPORT_ACTIONS,
  TEST_NOTIFICATION_ACTIONS,
);

module.exports = { ACTIONS, DUPLICATE_KEYS };