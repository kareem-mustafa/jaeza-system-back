const { z } = require("zod");
const mongoose = require("mongoose");

const STATUSES = ["open", "closed", "draft", "in_progress", "completed"];

const objectId = z
  .string({ invalid_type_error: "المعرّف يجب أن يكون نصاً", required_error: "المعرّف مطلوب" })
  .min(1, "المعرّف مطلوب")
  .refine((val) => mongoose.isValidObjectId(val), {
    message: "المعرّف غير صالح (يجب أن يكون 16 هكساديسيمال)",
  });

const statusEnum = z.enum(STATUSES, {
  errorMap: () => ({ message: "حالة الجائزة غير صالحة (يجب أن تكون: open، closed، draft، in_progress، completed)" }),
});

const dateString = z
  .string({ invalid_type_error: "التاريخ يجب أن يكون نصاً", required_error: "التاريخ مطلوب" })
  .min(1, "التاريخ مطلوب")
  .refine((val) => !isNaN(Date.parse(val)), { message: "صيغة التاريخ غير صالحة (يجب أن يكون بصيغة YYYY-MM-DD)" })
  .transform((val) => new Date(val));

const baseAwardShape = {
  category: objectId.optional(),
  type: objectId,
  title: z
    .string({ invalid_type_error: "عنوان الجائزة يجب أن يكون نصاً", required_error: "عنوان الجائزة مطلوب" })
    .trim()
    .min(3, "عنوان الجائزة لازم يكون 3 أحرف على الأقل")
    .max(200, "عنوان الجائزة طويل جدًا (الحد الأقصى 200 حرف)"),
  description: z
    .string({ invalid_type_error: "وصف الجائزة يجب أن يكون نصاً", required_error: "وصف الجائزة مطلوب" })
    .trim()
    .min(10, "الوصف لازم يكون 10 أحرف على الأقل")
    .max(2000, "الوصف طويل جدًا (الحد الأقصى 2000 حرف)"),
  startDate: dateString,
  endDate: dateString,
};

const withDateOrderCheck = (schema) =>
  schema.refine((data) => data.startDate < data.endDate, {
    message: "تاريخ البداية لازم يكون قبل تاريخ النهاية",
    path: ["endDate"],
  });

const addAwardSchema = withDateOrderCheck(
  z.object({
    ...baseAwardShape,
    status: statusEnum.optional(),
  }),
);

const updateAwardSchema = withDateOrderCheck(z.object(baseAwardShape));

const updateAwardStatusSchema = z.object({
  status: statusEnum,
});

module.exports = {
  addAwardSchema,
  updateAwardSchema,
  updateAwardStatusSchema,
  STATUSES,
};
