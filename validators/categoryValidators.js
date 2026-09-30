const { z } = require("zod");
const { enumOf, objectIdField } = require("./zodMessages");

const TITLES = [
  "العلوم الإنسانية والتربوية والتجارية",
  "العلوم والبحث العلمى التطبيقى",
];

// معرّف عام (متصدّر عشان يتستخدم في الـcontrollers/params).
const objectId = objectIdField("المعرّف");

const titleEnum = enumOf(TITLES, "عنوان الفئة");

const categoryShape = {
  type: objectIdField("معرّف النوع"),
  title: titleEnum,
};

const addCategorySchema = z.object(categoryShape);
const updateCategorySchema = z.object(categoryShape);

module.exports = { addCategorySchema, updateCategorySchema, objectId };