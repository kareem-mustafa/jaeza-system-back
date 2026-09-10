const { z } = require("zod");

const TITLES = [
  "العلوم الإنسانية والتربوية والتجارية",
  "العلوم والبحث العلمى التطبيقى",
];

const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, "معرف غير صالح");

const addCategorySchema = z.object({
  type: objectId,
  title: z.enum(TITLES, { errorMap: () => ({ message: "عنوان الفئة غير صالح" }) }),
});

const updateCategorySchema = z.object({
  type: objectId,
  title: z.enum(TITLES, { errorMap: () => ({ message: "عنوان الفئة غير صالح" }) }),
});

module.exports = { addCategorySchema, updateCategorySchema, objectId };