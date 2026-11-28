// ب-3 عنصر واحد من المشاركة في المؤتمرات الدولية وورش العمل.
const { Schema } = require("mongoose");

const CONFERENCE_TYPE_VALUES = [
  "حضور مؤتمر دولي",
  "حضور مؤتمر محلي",
  "تنظيم مؤتمر أو ورشة عمل أو رئاسة جلسات",
];

const conferenceParticipationEntrySchema = new Schema({
  _id: { type: Schema.Types.ObjectId, auto: true },
  type: { type: String, enum: CONFERENCE_TYPE_VALUES },
  pdf: { type: String, default: null },
  image: { type: String, default: null },
});

module.exports = conferenceParticipationEntrySchema;
module.exports.CONFERENCE_TYPE_VALUES = CONFERENCE_TYPE_VALUES;
