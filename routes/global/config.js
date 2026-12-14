const express = require("express");
const { getFormRules } = require("../../config/formRules");

const router = express.Router();

let cachedFull;
const getCachedFull = () => {
  if (!cachedFull) cachedFull = getFormRules();
  return cachedFull;
};

const setCacheHeaders = (res) => {
  res.set(
    "Cache-Control",
    "public, max-age=300, stale-while-revalidate=3600",
  );
};

router.get("/form-rules", (req, res) => {
  const key = req.query.key;
  if (key !== undefined && key !== "") {
    const data = getCachedFull();
    const value = data.forms?.[key] ?? data[key];
    if (value === undefined) {
      return res.status(400).json({
        success: false,
        code: "FORM_RULES_KEY_UNKNOWN",
        message: "قواعد الاستمارة المطلوبة غير معروفة.",
        hint: "يُرجى اختيار أحد مفاتيح القواعد المتاحة في الاستجابة الكاملة.",
      });
    }
    setCacheHeaders(res);
    return res.status(200).json({ success: true, data: value });
  }
  setCacheHeaders(res);
  return res.status(200).json({ success: true, data: getCachedFull() });
});

module.exports = router;
