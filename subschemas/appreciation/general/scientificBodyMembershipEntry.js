// ب-2 عنصر واحد من الانضمام لهيئات النشر الدولية أو العضوية في الجمعيات العلمية المتخصصة.
const { Schema } = require("mongoose");

const SCIENTIFIC_BODY_TYPE_VALUES = [
  "هيئة تحرير مجلة دولية مفهرسة في Scopus أو WoS",
  "عضوية جمعية علمية متخصصة",
  "هيئة تحرير مجلة محلية",
];

const scientificBodyMembershipEntrySchema = new Schema({
  _id: { type: Schema.Types.ObjectId, auto: true },
  type: { type: String, enum: SCIENTIFIC_BODY_TYPE_VALUES },
  pdf: { type: String, default: null },
  image: { type: String, default: null },
});

module.exports = scientificBodyMembershipEntrySchema;
module.exports.SCIENTIFIC_BODY_TYPE_VALUES = SCIENTIFIC_BODY_TYPE_VALUES;
