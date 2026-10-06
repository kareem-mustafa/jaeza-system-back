const { z } = require("zod");
const {
  nonEmptyString,
  textField,
  boolField,
  enumOf,
  objectIdField,
} = require("./zodMessages");
const { SCIENTIFIC_DEGREES } = require("../utils/academicDegrees");

const objectId = objectIdField("معرّف المؤلف");
const belongsToQU = boolField("هل المؤلف من جامعة قنا");

const nameAr = nonEmptyString("الاسم بالعربي", "الاسم بالعربي مطلوب", {
  min: 3,
  minMsg: "الاسم بالعربي قصير جداً (الحد الأدنى 3 أحرف)",
});
const nameEn = nonEmptyString("الاسم بالإنجليزي", "الاسم بالإنجليزي مطلوب", {
  min: 3,
  minMsg: "الاسم بالإنجليزي قصير جداً (الحد الأدنى 3 أحرف)",
});

const email = z
  .string({ error: "البريد الإلكتروني مطلوب" })
  .trim()
  .min(1, { error: "البريد الإلكتروني مطلوب", abort: true })
  .email({ error: "البريد الإلكتروني غير صحيح" })
  .transform((val) => val.toLowerCase());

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

const authorSchema = z.preprocess(
  normalizeAffiliation,
  z.object(authorShape).superRefine(affiliationRules),
);

const updateAuthorSchema = z.preprocess(
  normalizeAffiliation,
  z.object(authorShape).partial(),
);

const authorIdParamsSchema = z.object({ id: objectId });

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
  /**
   * ✅ جلب مؤلفات مستخدم تاني (صاحب الطلب اللي المحكّم/المشرف بيعدّله).
   *   مسموح للأدوار اللي بتشوف الطلبات (judge/admin/supervisor) بس،
   *   وأي دور تاني بيتجاهل الـparam ويرجع "مؤلفاتي" افتراضياً.
   */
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
