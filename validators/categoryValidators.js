const { z } = require("zod");

const TITLES = [
  "العلوم الإنسانية والتربوية والتجارية",
  "العلوم والبحث العلمى التطبيقى",
];

const objectId = z
  .string({ invalid_type_error: "المعرّف يجب أن يكون نصاً" })
  .trim()
  .regex(/^[0-9a-fA-F]{24}$/, "المعرّف غير صالح (يجب أن يكون 24 حرفاً هكساديسيمال)");

const titleEnum = z.enum(TITLES, {
  errorMap: () => ({
    message: `عنوان الفئة غير صالح (يجب أن يكون أحد: ${TITLES.join("، ")})`,
  }),
});

const categoryShape = {
  type: objectId,
  title: titleEnum,
};

const addCategorySchema = z.object(categoryShape);
const updateCategorySchema = z.object(categoryShape);

module.exports = { addCategorySchema, updateCategorySchema, objectId };