//المشاركة فى المؤتمرات الدولية او ورش العمل
const { Schema } = require("mongoose");
const itemFlagSchema = require("./itemFlag");

const conferenceParticipationSchema = new Schema(
  {
    isInternationalConference: itemFlagSchema,
    isLocalConference: itemFlagSchema,
    isParticipatingConference: itemFlagSchema,
    isInternationalArtsExhibition: itemFlagSchema,
    isLocalArtsExhibition: itemFlagSchema,
  },
  { _id: false },
);

module.exports = conferenceParticipationSchema;
