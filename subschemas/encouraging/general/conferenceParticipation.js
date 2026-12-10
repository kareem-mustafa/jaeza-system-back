// المشاركة في المؤتمرات الدولية أو ورش العمل — القطاع العلمي.
const { Schema } = require("mongoose");
const itemFlagSchema = require("./itemFlag");

const conferenceParticipationSchema = new Schema(
  {
    isInternationalConference: itemFlagSchema,
    isLocalConference: itemFlagSchema,
    isOrganizing: itemFlagSchema,
  },
  { _id: false },
);

module.exports = conferenceParticipationSchema;
