const { z } = require("zod");
const { enumOf, objectIdField } = require("./zodMessages");

const TITLES = [
  "جائزة الجامعة التقديرية",
  "جائزة الجامعة التشجيعية",
  "جائزة الجامعة للتفوق",
  "جائزة مساهمة تكليف النشر العلمى",
];

// معرّف عام (متصدّر عشان يتستخدم في الـcontrollers/params).
const objectId = objectIdField("المعرّف");

const titleEnum = enumOf(TITLES, "عنوان الجائزة");

const prizeShape = {
  title: titleEnum,
};

const addPrizeSchema = z.object(prizeShape);
const updatePrizeSchema = z.object(prizeShape);

module.exports = { addPrizeSchema, updatePrizeSchema, objectId };