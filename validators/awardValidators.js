const { z } = require("zod");
const mongoose = require("mongoose");

const STATUSES = ["open", "closed", "draft", "in_progress", "completed"];

// custom zod schema للتحقق من إن القيمة ObjectId صالح
const objectId = z
  .string({ required_error: "المعرف مطلوب" })
  .refine((val) => mongoose.isValidObjectId(val), {
    message: "معرف غير صالح",
  });

const statusEnum = z.enum(STATUSES, {
  errorMap: () => ({ message: "حالة الجائزة غير صالحة" }),
});

const dateString = z
  .string({ required_error: "التاريخ مطلوب" })
  .refine((val) => !isNaN(Date.parse(val)), { message: "صيغة التاريخ غير صالحة" })
  .transform((val) => new Date(val));

const baseAwardShape = {
  category: objectId.optional(),
  type: objectId,
  title: z
    .string({ required_error: "عنوان الجائزة مطلوب" })
    .trim()
    .min(3, "عنوان الجائزة لازم يكون 3 أحرف على الأقل")
    .max(200, "عنوان الجائزة طويل جدًا"),
  description: z
    .string({ required_error: "وصف الجائزة مطلوب" })
    .trim()
    .min(10, "الوصف لازم يكون 10 أحرف على الأقل")
    .max(2000, "الوصف طويل جدًا"),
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