const { z } = require("zod");
const {
  nonEmptyString,
  enumOf,
  dateField,
  objectIdField,
} = require("./zodMessages");

const STATUSES = ["open", "closed", "draft", "in_progress", "completed"];

const statusEnum = enumOf(STATUSES, "حالة الجائزة", true);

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

const withDateOrderCheck = (schema) =>
  schema.refine(
    // لو أي تاريخ فيه خطأ، رسالته الأصلية كفاية ومش محتاجين نضيف رسالة الترتيب.
    (data) =>
      !(data.startDate instanceof Date && data.endDate instanceof Date) ||
      data.startDate < data.endDate,
    {
      message: "تاريخ النهاية يجب أن يكون بعد تاريخ البداية",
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
  addAwardSchema,
  updateAwardSchema,
  updateAwardStatusSchema,
  STATUSES,
};