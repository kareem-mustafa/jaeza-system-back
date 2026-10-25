// عناوين الأنشطة المجتمعية لجائزة التقديرية — نسخة خاصة بالتقديرية من القائمة
// المشتركة زيادة "مشاركة في أعمال إنشائية" (موجودة في استمارة التقديرية ومش
// موجودة في القائمة المشتركة). القائمة المشتركة نفسها مبتتغيرش عشان
// ماتأثرش على جوائز التفوق والتشجيعية.
const { COMMUNITY_ACTIVITY_TITLES } = require("../../communityActivities");

const APPRECIATION_COMMUNITY_ACTIVITY_TITLES = [
  ...COMMUNITY_ACTIVITY_TITLES,
  "مشاركة في أعمال إنشائية",
];

module.exports = { APPRECIATION_COMMUNITY_ACTIVITY_TITLES };
