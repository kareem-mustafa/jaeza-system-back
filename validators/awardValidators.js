// Zod schemas للجوائز: إضافة جائزة، تعديل بياناتها، وتغيير حالتها (وتاريخ النهاية لازم يكون بعد البداية).

const { z } = require("zod");
const {
  nonEmptyString,
  enumOf,
  dateField,
  objectIdField,
} = require("./zodMessages");
const { AWARD_STATUS_VALUES } = require("../utils/awardStatus");

/* ================================================================== */
/* الحقول                                                               */
/* ================================================================== */

const STATUSES = AWARD_STATUS_VALUES;

const statusEnum = enumOf(STATUSES, "حالة الجائزة", true);

/* الحقول المشتركة بين الإضافة والتعديل (الفئة اختيارية لأن جائزة النشر العلمي من غير فئة) */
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

/* ================================================================== */
/* فحص ترتيب التواريخ                                                   */
/* ================================================================== */

/* تاريخ النهاية لازم يكون بعد البداية (لو أي تاريخ غلط، رسالته الأصلية كفاية) */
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

/* ================================================================== */
/* الـ schemas النهائية                                                 */
/* ================================================================== */

/* إضافة جائزة (الحالة اختيارية والافتراضي مسودة) */
const addAwardSchema = withDateOrderCheck(
  z.object({
    ...baseAwardShape,
    status: statusEnum.optional(),
  }),
);

/* تعديل بيانات الجائزة (من غير الحالة) */
const updateAwardSchema = withDateOrderCheck(z.object(baseAwardShape));

/* تغيير حالة الجائزة */
const updateAwardStatusSchema = z.object({
  status: statusEnum,
});

module.exports = {
  addAwardSchema,
  updateAwardSchema,
  updateAwardStatusSchema,
  STATUSES,
};