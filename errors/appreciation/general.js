const { GLOBAL_ERRORS } = require("../../config/formRules");

const HINTS = {
  "administrativePosition": "يُرجى اختيار المنصب الإداري من: رئيس جامعة، نائب رئيس جامعة، مناصب مرموقة خارج الجامعة، عميد كلية، وكيل كلية، رئيس قسم، مدير برنامج أكاديمي.",
  "judgeIds": "يُرجى اختيار محكّم واحد على الأقل وحتى 3 محكّمين محكّمين نشطين. ولا يمكن تعيين مقدّم الطلب محكّمًا على طلبه."
};

module.exports = { GLOBAL_ERRORS, HINTS };
