// Zod schemas لكتالوج الجوائز: الأنواع (Prize) والفئات (Category) والجوائز (Award) والمؤلفين (Author).

const { z } = require("zod");
const {
  nonEmptyString,
  textField,
  boolField,
  enumOf,
  dateField,
  objectIdField,
} = require("./zodMessages");
const { AWARD_STATUS_VALUES } = require("../utils/awardStatus");
const { SCIENTIFIC_DEGREES } = require("../utils/academicDegrees");

const PRIZE_TITLES = [
  "جائزة الجامعة التقديرية",
  "جائزة الجامعة التشجيعية",
  "جائزة الجامعة للتفوق",
  "جائزة مساهمة تكليف النشر العلمى",
];

const prizeTitleEnum = enumOf(PRIZE_TITLES, "عنوان الجائزة");

const prizeShape = {
  title: prizeTitleEnum,
};

const addPrizeSchema = z.object(prizeShape);
const updatePrizeSchema = z.object(prizeShape);

const CATEGORY_TITLES = [
  "العلوم الإنسانية والتربوية والتجارية",
  "العلوم والبحث العلمى التطبيقى",
];

const categoryTitleEnum = enumOf(CATEGORY_TITLES, "عنوان الفئة");

const categoryShape = {
  type: objectIdField("معرّف النوع"),
  title: categoryTitleEnum,
};

const addCategorySchema = z.object(categoryShape);
const updateCategorySchema = z.object(categoryShape);

const STATUSES = AWARD_STATUS_VALUES;

const statusEnum = enumOf(STATUSES, "حالة الجائزة", true);

/* الحقول المشتركة بين الإضافة والتعديل (الفئة اختيارية لأن جائزة النشر العلمي لا فئة لها) */
const baseAwardShape = {
  category: objectIdField("معرّف الفئة").optional(),
  type: objectIdField("معرّف نوع الجائزة"),
  title: nonEmptyString("عنوان الجائزة", "عنوان الجائزة مطلوب", {
    min: 3,
    minMsg: "عنوان الجائزة قصير جداً، يجب ألا يقل عن 3 أحرف",
    max: 200,
    maxMsg: "عنوان الجائزة طويل جداً، يجب ألا يزيد عن 200 حرف",
  }).optional(),
  description: nonEmptyString("وصف الجائزة", "وصف الجائزة مطلوب", {
    min: 10,
    minMsg: "وصف الجائزة قصير جداً، يجب ألا يقل عن 10 أحرف",
    max: 2000,
    maxMsg: "وصف الجائزة طويل جداً، يجب ألا يزيد عن 2000 حرف",
  }),
  startDate: dateField("تاريخ البداية", "تاريخ البداية مطلوب"),
  endDate: dateField("تاريخ النهاية", "تاريخ النهاية مطلوب"),
};

/* تاريخ النهاية يجب أن يكون بعد البداية (إذا كان أحد التاريخين خاطئًا تُعتمد رسالته الأصلية) */
const withDateOrderCheck = (schema) =>
  schema.refine(
    (data) =>
      !(data.startDate instanceof Date && data.endDate instanceof Date) ||
      data.startDate < data.endDate,
    {
      message: "تاريخ النهاية يجب أن يكون بعد تاريخ البداية",
      path: ["endDate"],
    },
  );

/* إضافة جائزة (الحالة اختيارية والافتراضي مسودة) */
const addAwardSchema = withDateOrderCheck(
  z.object({
    ...baseAwardShape,
    status: statusEnum.optional(),
  }),
);

/* تعديل بيانات الجائزة (بدون الحالة) */
const updateAwardSchema = withDateOrderCheck(z.object(baseAwardShape));

/* تغيير حالة الجائزة */
const updateAwardStatusSchema = z.object({
  status: statusEnum,
});

const objectId = objectIdField("معرّف المؤلف");
const belongsToQU = boolField("هل المؤلف من جامعة قنا");

/* الاسم (عربي / إنجليزي): مطلوب، 3 أحرف على الأقل */
const nameField = (label) =>
  nonEmptyString(`الاسم ${label}`, `الاسم ${label} مطلوب`, {
    min: 3,
    minMsg: `الاسم ${label} قصير جداً (الحد الأدنى 3 أحرف)`,
  });

const nameAr = nameField("بالعربي");
const nameEn = nameField("بالإنجليزي");

/* الإيميل: مطلوب وصحيح ويتحوّل لحروف صغيرة */
const email = z
  .string({ error: "البريد الإلكتروني مطلوب" })
  .trim()
  .min(1, { error: "البريد الإلكتروني مطلوب", abort: true })
  .email({ error: "البريد الإلكتروني غير صحيح" })
  .transform((val) => val.toLowerCase());

/* الرقم القومي: اختياري (14 رقم)، والنص الفاضي أو null يتحوّل لـ undefined */
const nationalId = z
  .union([
    z
      .string({ error: "الرقم القومي يجب أن يكون نصاً" })
      .trim()
      .regex(/^\d{14}$/, { error: "الرقم القومي يجب أن يكون 14 رقمًا" }),
    z.literal(""),
    z.null(),
    z.undefined(),
  ])
  .transform((val) => {
    if (val === "" || val === null || val === undefined) return undefined;
    return val;
  })
  .optional();

const job = textField("الوظيفة", 100);
const academicDegree = enumOf(SCIENTIFIC_DEGREES, "الدرجة العلمية", true);

const university = textField("اسم الجامعة", 150).optional();
const college = textField("اسم الكلية", 150).optional();
const department = textField("اسم القسم", 150).optional();

const authorShape = {
  belongsToQU,
  nationalId,
  nameAr,
  nameEn,
  email,
  university,
  college,
  department,
  job,
  academicDegree,
};

/* إذا كان المؤلف من جامعة قنا: الكلية والقسم والرقم القومي مطلوبان */
const affiliationRules = (data, ctx) => {
  if (!data?.belongsToQU) return;

  for (const field of ["college", "department"]) {
    if (!data[field]) {
      ctx.addIssue({
        code: "custom",
        path: [field],
        message: "هذا الحقل مطلوب إذا كان المؤلف من جامعة قنا",
      });
    }
  }

  if (!data.nationalId) {
    ctx.addIssue({
      code: "custom",
      path: ["nationalId"],
      message: "الرقم القومي مطلوب إذا كان المؤلف من جامعة قنا",
    });
  }
};

/* تنظيف قبل الفحص: النص الفاضي يتحوّل لـ undefined، ومؤلف جامعة قنا لا يحتاج اسم جامعة */
const normalizeAffiliation = (data) => {
  if (!data || typeof data !== "object") return data;

  const out = { ...data };

  for (const field of ["university", "college", "department", "nationalId"]) {
    if (typeof out[field] === "string" && !out[field].trim()) {
      out[field] = undefined;
    }
  }

  if (out.belongsToQU === true) {
    out.university = undefined;
  }

  return out;
};

/* إنشاء مؤلف (كل الحقول المطلوبة + قواعد الانتماء) */
const authorSchema = z.preprocess(
  normalizeAffiliation,
  z.object(authorShape).superRefine(affiliationRules),
);

/* تعديل جزئي (الكنترولر يدمج مع المستند القديم ثم يفحص بـ authorSchema) */
const updateAuthorSchema = z.preprocess(
  normalizeAffiliation,
  z.object(authorShape).partial(),
);

/* الـ id في المسار */
const authorIdParamsSchema = z.object({ id: objectId });

/*
 * قائمة المؤلفين: بحث وفلتر قنا وصفحات.
 * owner = مؤلفات صاحب طلب معيّن (مسموح للإدارة، وللمحكّم إذا كان الطلب معيّنًا عليه، وغير ذلك يُتجاهل).
 */
const listAuthorsQuerySchema = z.object({
  search: z
    .string({ error: "كلمة البحث يجب أن تكون نصاً" })
    .trim()
    .max(150, { error: "كلمة البحث طويلة جداً (الحد الأقصى 150 حرفاً)" })
    .optional(),
  belongsToQU: z
    .enum(["true", "false"], {
      error: 'قيمة belongsToQU يجب أن تكون "true" أو "false"',
    })
    .optional(),
  owner: objectId.optional(),
  page: z.coerce
    .number({ error: "رقم الصفحة يجب أن يكون رقماً" })
    .int({ error: "رقم الصفحة يجب أن يكون رقماً صحيحاً" })
    .min(1, { error: "رقم الصفحة يبدأ من 1" })
    .default(1),
  limit: z.coerce
    .number({ error: "حدود الصفحة يجب أن يكون رقماً" })
    .int({ error: "حدود الصفحة يجب أن يكون رقماً صحيحاً" })
    .min(1, { error: "حدود الصفحة يجب أن تكون 1 على الأقل" })
    .max(100, { error: "حدود الصفحة يجب أن تكون 100 على الأكثر" })
    .default(10),
});

module.exports = {
  PRIZE_TITLES,
  CATEGORY_TITLES,
  addPrizeSchema,
  updatePrizeSchema,
  addCategorySchema,
  updateCategorySchema,
  addAwardSchema,
  updateAwardSchema,
  updateAwardStatusSchema,
  authorSchema,
  updateAuthorSchema,
  authorIdParamsSchema,
  listAuthorsQuerySchema,
  normalizeAffiliation,
};
