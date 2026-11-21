// الانشطة العلمية
const { Schema } = require("mongoose");

const awardsGrantsPatentsSchema = require("./awardsGrantsPatents");
const scientificBodyMembershipSchema = require("./scientificBodyMembership");
const conferenceParticipationSchema = require("./conferenceParticipation");
const thesisSupervisionSchema = require("./thesisSupervision");
const publicationEntrySchema = require("./publicationEntry");
const reviewActivitiesSchema = require("./reviewActivities");
const fundedResearchSchema = require("./fundedResearch");
const bookTranslationSchema = require("./bookTranslation");
const bookTranslationEntrySchema = require("./bookTranslationEntry");
const communityActivityEntrySchema = require("./communityActivityEntry");
const administrativePositionSchema = require("./administrativePosition");

const academicActivitiesSchema = new Schema(
  {
    thesisSupervision: thesisSupervisionSchema,
    publishedWorks: [publicationEntrySchema],
    reviewActivities: reviewActivitiesSchema,
    // بند العدّ القديم (التشجيعية) + قائمة الترجمات بعناوين (التقديرية — العلوم الإنسانية)
    bookTranslation: bookTranslationSchema,
    bookTranslations: [bookTranslationEntrySchema],
  },
  { _id: false },
);

const scientificActivitySchema = new Schema(
  {
    awardsGrantsPatents: awardsGrantsPatentsSchema,
    scientificBodyMembership: scientificBodyMembershipSchema,
    conferenceParticipation: conferenceParticipationSchema,
    thesisSupervision: thesisSupervisionSchema,
    publishedWorks: [publicationEntrySchema],
    reviewActivities: reviewActivitiesSchema,
    fundedResearch: fundedResearchSchema,
    academicActivities: academicActivitiesSchema,
    communityActivities: [communityActivityEntrySchema],
    administrativePositions: [administrativePositionSchema],
  },
  { _id: false },
);

module.exports = scientificActivitySchema;
