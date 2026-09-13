const { z } = require("zod");

const TITLES = [
  "جائزة الجامعة التقديرية",
  "جائزة الجامعة التشجيعية",
  "جائزة الجامعة للتفوق",
  "جائزة مساهمة تكليف النشر العلمى",
];

const objectId = z.string({ invalid_type_error: "المعرّف يجب أن يكون نصاً" }).regex(/^[0-9a-fA-F]{24}$/, "المعرّف غير صالح (يجب أن يكون 16 هكساديسيمال)");

const addPrizeSchema = z.object({
  title: z.enum(TITLES, { errorMap: () => ({ message: "عنوان الجائزة غير صالح (يجب أن يكون أحد: الجامعة التقديرية، الجامعة التشجيعية، الجامعة للتفوق، مساهمة تكليف النشر العلمى)" }) }),
});

const updatePrizeSchema = z.object({
  title: z.enum(TITLES, { errorMap: () => ({ message: "عنوان الجائزة غير صالح (يجب أن يكون أحد: الجامعة التقديرية، الجامعة التشجيعية، الجامعة للتفوق، مساهمة تكليف النشر العلمى)" }) }),
});

module.exports = { addPrizeSchema, updatePrizeSchema, objectId };
