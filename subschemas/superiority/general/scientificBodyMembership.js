// الانضمام لهيئات النشر الدولية أو عضوية الجمعيات العلمية المتخصصة — القطاع العلمي.
const { Schema } = require("mongoose");
const itemFlagSchema = require("./itemFlag");

const scientificBodyMembershipSchema = new Schema(
  {
    // هيئة تحرير مجلة دولية مفهرسة في Scopus/WOS
    isInternational: itemFlagSchema,
    // عضوية جمعية علمية متخصصة
    isSpecial: itemFlagSchema,
    // هيئة تحرير مجلة علمية محلية
    isLocal: itemFlagSchema,
  },
  { _id: false },
);

module.exports = scientificBodyMembershipSchema;
