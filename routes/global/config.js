// مسارات مشترك على /api/config: GET /form-rules.
const express = require("express");
const { getFormRules } = require("../../config/formRules");

const router = express.Router();

router.get("/form-rules", (req, res) => {
  const key = req.query.key;
  if (key !== undefined && key !== "") {
    const data = getFormRules();
    const value = data.forms?.[key] ?? data[key];
    if (value === undefined) {
      return res.status(400).json({
        success: false,
        code: "FORM_RULES_KEY_UNKNOWN",
        message: "قواعد الاستمارة المطلوبة غير معروفة.",
        hint: "يُرجى اختيار أحد مفاتيح القواعد المتاحة في الاستجابة الكاملة.",
      });
    }
    return res.status(200).json({ success: true, data: value });
  }
  return res.status(200).json({ success: true, data: getFormRules() });
});

module.exports = router;
