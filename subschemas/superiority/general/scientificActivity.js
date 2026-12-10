// بنود النشاط العلمي — القطاع العلمي (8 بنود).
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

const scientificActivitySchema = new Schema(
  {
    awardsGrantsPatents: awardsGrantsPatentsSchema,
    scientificBodyMembership: scientificBodyMembershipSchema,
    conferenceParticipation: conferenceParticipationSchema,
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
