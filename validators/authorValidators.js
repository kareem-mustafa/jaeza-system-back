// Zod schemas للمؤلفين: إنشاء مؤلف، تعديل جزئي، الـ id في الـ params، وقائمة المؤلفين (بحث وفلترة وصفحات).

const { z } = require("zod");
const {
  nonEmptyString,
  textField,
  boolField,
  enumOf,
  objectIdField,
} = require("./zodMessages");
const { SCIENTIFIC_DEGREES } = require("../utils/academicDegrees");

/* ================================================================== */
/* الحقول                                                               */
/* ================================================================== */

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

/* الرقم القومي: اختياري (14 رقم)، والفاضي أو null بيتحوّل لـ undefined */
const nationalId = z
  .union([
    z
      .string({ error: "الرقم القومي يجب أن يكون نصاً" })
      .trim()
      .regex(/^\d{14}$/, { error: "الرقم القومي لازم يكون 14 رقم" }),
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

/* ================================================================== */
/* شكل المؤلف وقواعد الانتماء لجامعة قنا                                */
/* ================================================================== */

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

/* لو المؤلف من جامعة قنا: الكلية والقسم والرقم القومي مطلوبين */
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

/* تنضيف قبل الفحص: النص الفاضي يتحوّل لـ undefined، ومؤلف قنا مبيحتاجش اسم جامعة */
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

/* ================================================================== */
/* الـ schemas النهائية                                                 */
/* ================================================================== */

/* إنشاء مؤلف (كل الحقول المطلوبة + قواعد الانتماء) */
const authorSchema = z.preprocess(
  normalizeAffiliation,
  z.object(authorShape).superRefine(affiliationRules),
);

/* تعديل جزئي (الكنترولر بيدمج مع القديم ويفحص بـ authorSchema بعد كده) */
const updateAuthorSchema = z.preprocess(
  normalizeAffiliation,
  z.object(authorShape).partial(),
);

/* الـ id في المسار */
const authorIdParamsSchema = z.object({ id: objectId });

/*
 * قائمة المؤلفين: بحث وفلتر قنا وصفحات.
 * owner = مؤلفات صاحب طلب معيّن (مسموح للإدارة، وللمحكّم لو الطلب معيّن عليه، وغير كده بيتجاهل).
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
    .min(1, { error: "حدود الصفحة لازم تكون 1 على الأقل" })
    .max(100, { error: "حدود الصفحة لازم تكون 100 على الأكثر" })
    .default(10),
});

module.exports = {
  SCIENTIFIC_DEGREES,
  objectId,
  authorSchema,
  updateAuthorSchema,
  authorIdParamsSchema,
  listAuthorsQuerySchema,
  normalizeAffiliation,
  affiliationRules,
};