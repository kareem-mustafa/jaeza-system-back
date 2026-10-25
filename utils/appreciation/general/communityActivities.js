// عناوين الأنشطة المجتمعية لجائزة التقديرية — نسخة خاصة بالتقديرية من القائمة
// المشتركة زيادة "مشاركة في أعمال إنشائية" (موجودة في استمارة التقديرية ومش
// موجودة في القائمة المشتركة). القائمة المشتركة نفسها مبتتغيرش عشان
// ماتأثرش على جوائز التفوق والتشجيعية.
const { COMMUNITY_ACTIVITY_TITLES } = require("../../communityActivities");

// نزيل "مناصب إدارية" من قائمة التقديرية لأن المناصب الإدارية لها مصفوفة مستقلة (administrativePositions) مع ملف إثبات خاص بها، ولا يجب أن تُحسب مرتين.
const baseTitles = COMMUNITY_ACTIVITY_TITLES.filter(
  (t) => t !== "مناصب إدارية"
);

const APPRECIATION_COMMUNITY_ACTIVITY_TITLES = [
  ...baseTitles,
  "مشاركة في أعمال إنشائية",
];

module.exports = { APPRECIATION_COMMUNITY_ACTIVITY_TITLES };
