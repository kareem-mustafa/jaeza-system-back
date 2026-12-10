// الانضمام لهيئات النشر الدولية أو عضوية الجمعيات العلمية المتخصصة — القطاع العلمي.
const { Schema } = require("mongoose");
const itemFlagSchema = require("./itemFlag");

const scientificBodyMembershipSchema = new Schema(
  {
    isInternational: itemFlagSchema,
    isSpecial: itemFlagSchema,
    isLocal: itemFlagSchema,
  },
  { _id: false },
);

module.exports = scientificBodyMembershipSchema;
