const express = require("express");
const { getFormRules } = require("../../config/formRules");

// سجل رقيق يوجّه مفاتيح جوائز العلوم الإنسانية إلى ملفات قواعدها الخاصة
// (المحتوى مطابق حرفيًا لما كان يُبنى سابقًا — نفس الاستجابة ونفس الشكل).
// لا يحتوي أي محتوى قواعد هنا: كل جائزة تملك ملفها الكامل.
const HUMAN_RULES_REGISTRY = {
  appreciationHuman: require("../../formRules/appreciation/human"),
  appreciationGeneral: require("../../formRules/appreciation/general"),
  encouragingHuman: require("../../formRules/encouraging/human"),
  superiorityHuman: require("../../formRules/superiority/human"),
  superiority: require("../../formRules/superiority/general"),
  encouraging: require("../../formRules/encouraging/general"),
};

const buildFormRules = () => {
  const data = getFormRules();
  const forms = { ...data.forms };
  for (const rules of Object.values(HUMAN_RULES_REGISTRY)) {
    Object.assign(forms, rules.forms);
  }
  return { ...data, forms };
};

const router = express.Router();

router.get("/form-rules", (req, res) => {
  // الاستعلام بمفتاح واحد (?key=...) يرجّع قواعد المفتاح فقط،
  // والمفتاح غير المعروف يرجّع خطأً عربيًا. بدون مفتاح: نفس الاستجابة الكاملة السابقة.
  const key = req.query.key;
  if (key !== undefined && key !== "") {
    const data = buildFormRules();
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
  return res.status(200).json({ success: true, data: buildFormRules() });
});

module.exports = router;
