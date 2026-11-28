// المشاركة في المؤتمرات الدولية أو ورش العمل — القطاع العلمي.
const { Schema } = require("mongoose");
const itemFlagSchema = require("./itemFlag");

const conferenceParticipationSchema = new Schema(
  {
    // حضور مؤتمر دولي (1)
    isInternationalConference: itemFlagSchema,
    // حضور مؤتمر محلي (0.5)
    isLocalConference: itemFlagSchema,
    // تنظيم مؤتمر/ورشة عمل أو رئاسة جلسات (0.5)
    isOrganizing: itemFlagSchema,
  },
  { _id: false },
);

module.exports = conferenceParticipationSchema;
