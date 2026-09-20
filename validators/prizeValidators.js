const { z } = require("zod");

const TITLES = [
  "جائزة الجامعة التقديرية",
  "جائزة الجامعة التشجيعية",
  "جائزة الجامعة للتفوق",
  "جائزة مساهمة تكليف النشر العلمى",
];

const objectId = z
  .string({ invalid_type_error: "المعرّف يجب أن يكون نصاً" })
  .trim()
  .regex(/^[0-9a-fA-F]{24}$/, "المعرّف غير صالح (يجب أن يكون 24 حرفاً هكساديسيمال)");

const titleEnum = z.enum(TITLES, {
  errorMap: () => ({
    message:
      "عنوان الجائزة غير صالح (يجب أن يكون أحد: الجامعة التقديرية، الجامعة التشجيعية، الجامعة للتفوق، مساهمة تكليف النشر العلمى)",
  }),
});

const prizeShape = {
  title: titleEnum,
};

const addPrizeSchema = z.object(prizeShape);
const updatePrizeSchema = z.object(prizeShape);

module.exports = { addPrizeSchema, updatePrizeSchema, objectId };