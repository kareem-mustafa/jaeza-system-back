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
    minMsg: "يُرجى ألا يقل عنوان الجائزة عن 3 أحرف.",
    max: 200,
    maxMsg: "يُرجى ألا يزيد عنوان الجائزة عن 200 حرف.",
  }).optional(),
  description: nonEmptyString("وصف الجائزة", "وصف الجائزة مطلوب", {
    min: 10,
    minMsg: "يُرجى ألا يقل وصف الجائزة عن 10 أحرف.",
    max: 2000,
    maxMsg: "يُرجى ألا يزيد وصف الجائزة عن 2000 حرف.",
  }),
  startDate: dateField("تاريخ البداية", "تاريخ البداية مطلوب"),
  endDate: dateField("تاريخ النهاية", "تاريخ النهاية مطلوب"),
  /* دورة الجائزة النصية (اختياري) مثل: 2025-2026 */
  year: textField("دورة الجائزة", 50).optional(),
};

/* تاريخ النهاية يجب أن يكون بعد البداية (إذا كان أحد التاريخين خاطئًا تُعتمد رسالته الأصلية) */
const withDateOrderCheck = (schema) =>
  schema.refine(
    (data) =>
      !(data.startDate instanceof Date && data.endDate instanceof Date) ||
      data.startDate < data.endDate,
    {
      message: "يُرجى اختيار تاريخ نهاية لاحق لتاريخ البداية.",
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
    minMsg: `يُرجى ألا يقل الاسم ${label} عن 3 أحرف.`,
  });

const nameAr = nameField("بالعربي");
const nameEn = nameField("بالإنجليزي");

/* الإيميل: مطلوب وصحيح ويتحوّل لحروف صغيرة */
const email = z
  .string({ error: "يُرجى إدخال البريد الإلكتروني." })
  .trim()
  .min(1, { error: "يُرجى إدخال البريد الإلكتروني.", abort: true })
  .email({ error: "يُرجى إدخال بريد إلكتروني صحيح." })
  .transform((val) => val.toLowerCase());

/* الرقم القومي: اختياري (14 رقم)، والنص الفاضي أو null يتحوّل لـ undefined */
const nationalId = z
  .union([
    z
      .string({ error: "يُرجى إرسال الرقم القومي كنص." })
      .trim()
      .regex(/^\d{14}$/, { error: "يُرجى إدخال الرقم القومي في 14 رقمًا." }),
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
        message: "يُرجى إدخال هذا الحقل إذا كان المؤلف من جامعة قنا.",
      });
    }
  }

  if (!data.nationalId) {
    ctx.addIssue({
      code: "custom",
      path: ["nationalId"],
      message: "يُرجى إدخال الرقم القومي إذا كان المؤلف من جامعة قنا.",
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
    .string({ error: "يُرجى إرسال كلمة البحث كنص." })
    .trim()
    .max(150, { error: "يُرجى ألا تزيد كلمة البحث عن 150 حرفًا." })
    .optional(),
  belongsToQU: z
    .enum(["true", "false"], {
      error: 'يُرجى تحديد ما إذا كان المؤلف من جامعة قنا، باختيار "نعم" أو "لا".',
    })
    .optional(),
  owner: objectId.optional(),
  /* جلب أسماء مؤلفين بمعرّفاتهم: "id1,id2" أو array من query */
  ids: z
    .union([
      z
        .string({ error: "يُرجى إرسال معرّفات المؤلفين كنص مفصول بفواصل." })
        .trim()
        .max(4000, { error: "يُرجى ألا يزيد طول معرّفات المؤلفين عن 4000 حرف." }),
      z.array(z.string().trim(), {
        error: "يُرجى إرسال معرّفات المؤلفين كقائمة.",
      }),
    ])
    .optional(),
  page: z.coerce
    .number({ error: "يُرجى إرسال رقم الصفحة كرقم." })
    .int({ error: "يُرجى إرسال رقم الصفحة كعدد صحيح." })
    .min(1, { error: "يُرجى ألا يقل رقم الصفحة عن 1." })
    .default(1),
  limit: z.coerce
    .number({ error: "يُرجى إرسال حد الصفحة كرقم." })
    .int({ error: "يُرجى إرسال حد الصفحة كعدد صحيح." })
    .min(1, { error: "يُرجى ألا يقل حد الصفحة عن 1." })
    .max(100, { error: "يُرجى ألا يزيد حد الصفحة عن 100." })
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
