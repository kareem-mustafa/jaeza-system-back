// بنود النشاط العلمي والمجتمعي — القطاع العلمي (6 بنود، الرابع مدموج).
const { Schema } = require("mongoose");

const awardsGrantsPatentsSchema = require("./awardsGrantsPatents");
const scientificBodyMembershipSchema = require("./scientificBodyMembership");
const conferenceParticipationSchema = require("./conferenceParticipation");
const thesisSupervisionSchema = require("./thesisSupervision");
const publicationSchema = require("./publication");
const reviewActivitiesSchema = require("./reviewActivities");
const fundedResearchSchema = require("./fundedResearch");
const communityActivitySchema = require("./communityActivity");
const administrativePositionSchema = require("./administrativePosition");

const academicActivitiesSchema = new Schema(
  {
    thesisSupervision: thesisSupervisionSchema,
    publishedWorks: [publicationSchema],
    reviewActivities: reviewActivitiesSchema,
  },
  { _id: false },
);

const scientificActivitySchema = new Schema(
  {
    awardsGrantsPatents: awardsGrantsPatentsSchema,
    scientificBodyMembership: scientificBodyMembershipSchema,
    conferenceParticipation: conferenceParticipationSchema,
    academicActivities: academicActivitiesSchema,
    thesisSupervision: thesisSupervisionSchema,
    publishedWorks: [publicationSchema],
    reviewActivities: reviewActivitiesSchema,
    fundedResearch: fundedResearchSchema,
    communityActivities: [communityActivitySchema],
    administrativePositions: [administrativePositionSchema],
  },
  { _id: false },
);

module.exports = scientificActivitySchema;
