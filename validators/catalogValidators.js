// تحقق Zod لـمشترك: PRIZE_TITLES، CATEGORY_TITLES، addPrizeSchema، updatePrizeSchema، addCategorySchema، updateCategorySchema، addAwardSchema، updateAwardSchema.
const { z } = require("zod");
const {
  nonEmptyString,
  textField,
  enumOf,
  dateField,
  objectIdField,
} = require("./zodMessages");
const { AWARD_STATUS_VALUES } = require("../utils/awardStatus");

const PRIZE_TITLES = [
  "جائزة الجامعة التقديرية",
  "جائزة الجامعة التشجيعية",
  "جائزة الجامعة للتفوق",
  "جائزة مساهمة تكليف النشر العلمى",
];

const prizeTitleEnum = enumOf(PRIZE_TITLES, "عنوان الجائزة");

const prizeShape = {
  title: prizeTitleEnum,
};

const addPrizeSchema = z.object(prizeShape);
const updatePrizeSchema = z.object(prizeShape);

const CATEGORY_TITLES = [
  "العلوم الإنسانية والتربوية والتجارية",
  "العلوم والبحث العلمى التطبيقى",
];

const categoryTitleEnum = enumOf(CATEGORY_TITLES, "عنوان الفئة");

const categoryShape = {
  type: objectIdField("معرّف النوع"),
  title: categoryTitleEnum,
};

const addCategorySchema = z.object(categoryShape);
const updateCategorySchema = z.object(categoryShape);

const STATUSES = AWARD_STATUS_VALUES;

const statusEnum = enumOf(STATUSES, "حالة الجائزة", true);

 
const baseAwardShape = {
  category: objectIdField("معرّف الفئة").optional(),
  type: objectIdField("معرّف نوع الجائزة"),
  title: nonEmptyString("عنوان الجائزة", "عنوان الجائزة مطلوب", {
    min: 3,
    minMsg: "يُرجى ألا يقل عنوان الجائزة عن 3 أحرف.",
    max: 200,
    maxMsg: "يُرجى ألا يزيد عنوان الجائزة عن 200 حرف.",
  }).optional(),
  description: nonEmptyString("وصف الجائزة", "وصف الجائزة مطلوب", {
    min: 10,
    minMsg: "يُرجى ألا يقل وصف الجائزة عن 10 أحرف.",
    max: 2000,
    maxMsg: "يُرجى ألا يزيد وصف الجائزة عن 2000 حرف.",
  }),
  startDate: dateField("تاريخ البداية", "تاريخ البداية مطلوب"),
  endDate: dateField("تاريخ النهاية", "تاريخ النهاية مطلوب"),
   
  year: textField("دورة الجائزة", 50).optional(),
};

 
const withDateOrderCheck = (schema) =>
  schema.refine(
    (data) =>
      !(data.startDate instanceof Date && data.endDate instanceof Date) ||
      data.startDate < data.endDate,
    {
      message: "يُرجى اختيار تاريخ نهاية لاحق لتاريخ البداية.",
      path: ["endDate"],
    },
  );

 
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
  PRIZE_TITLES,
  CATEGORY_TITLES,
  addPrizeSchema,
  updatePrizeSchema,
  addCategorySchema,
  updateCategorySchema,
  addAwardSchema,
  updateAwardSchema,
  updateAwardStatusSchema,
};
