const { z } = require("zod");

const TITLES = [
  "العلوم الإنسانية والتربوية والتجارية",
  "العلوم والبحث العلمى التطبيقى",
];

const objectId = z.string({ invalid_type_error: "المعرّف يجب أن يكون نصاً" }).regex(/^[0-9a-fA-F]{24}$/, "المعرّف غير صالح (يجب أن يكون 16 هكساديسيمال)");

const addCategorySchema = z.object({
  type: objectId,
  title: z.enum(TITLES, { errorMap: () => ({ message: "عنوان الفئة غير صالح (يجب أن يكون أحد: العلوم الإنسانية والتربوية والتجارية، العلوم والبحث العلمى التطبيقى)" }) }),
});

const updateCategorySchema = z.object({
  type: objectId,
  title: z.enum(TITLES, { errorMap: () => ({ message: "عنوان الفئة غير صالح (يجب أن يكون أحد: العلوم الإنسانية والتربوية والتجارية، العلوم والبحث العلمى التطبيقى)" }) }),
});

module.exports = { addCategorySchema, updateCategorySchema, objectId };
