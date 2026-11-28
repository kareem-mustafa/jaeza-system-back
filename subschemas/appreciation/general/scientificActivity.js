// النشاط العلمي لجائزة التقديرية (القطاع العلمي) — استمارة (21):
// ب) الأنشطة العلمية (بنود 1-7 بمجموع 40) + ج) الأنشطة المجتمعية والمناصب الإدارية (20).
// كل بند قائمة عناصر، وكل عنصر له ملف إثباته (pdf/image) بنفس آلية القطاع الإنساني.
const { Schema } = require("mongoose");

const awardsGrantsPatentsEntrySchema = require("./awardsGrantsPatentsEntry");
const scientificBodyMembershipEntrySchema = require("./scientificBodyMembershipEntry");
const conferenceParticipationEntrySchema = require("./conferenceParticipationEntry");
const thesisSupervisionEntrySchema = require("./thesisSupervisionEntry");
const publicationEntrySchema = require("./publicationEntry");
const reviewActivitiesEntrySchema = require("./reviewActivitiesEntry");
const fundedResearchEntrySchema = require("./fundedResearchEntry");
const communityActivityEntrySchema = require("./communityActivityEntry");
const administrativePositionEntrySchema = require("./administrativePositionEntry");

const scientificActivitySchema = new Schema(
  {
    awardsGrantsPatents: [awardsGrantsPatentsEntrySchema],
    scientificBodyMembership: [scientificBodyMembershipEntrySchema],
    conferenceParticipation: [conferenceParticipationEntrySchema],
    thesisSupervision: [thesisSupervisionEntrySchema],
    publishedWorks: [publicationEntrySchema],
    reviewActivities: [reviewActivitiesEntrySchema],
    fundedResearch: [fundedResearchEntrySchema],
    communityActivities: [communityActivityEntrySchema],
    administrativePositions: [administrativePositionEntrySchema],
  },
  { _id: false },
);

module.exports = scientificActivitySchema;
