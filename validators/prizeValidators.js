const { z } = require("zod");

const TITLES = [
  "جائزة الجامعة التقديرية",
  "جائزة الجامعة التشجيعية",
  "جائزة الجامعة للتفوق",
  "جائزة مساهمة تكليف النشر العلمى",
];

const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, "معرف غير صالح");

const addPrizeSchema = z.object({
  title: z.enum(TITLES, { errorMap: () => ({ message: "عنوان الجائزة غير صالح" }) }),
});

const updatePrizeSchema = z.object({
  title: z.enum(TITLES, { errorMap: () => ({ message: "عنوان الجائزة غير صالح" }) }),
});

module.exports = { addPrizeSchema, updatePrizeSchema, objectId };