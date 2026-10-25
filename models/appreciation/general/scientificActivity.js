// النشاط العلمي لجائزة التقديرية (العلوم) — نفس تركيبة الـ subschema المشتركة
// مع نسختين خاصتين بالتقديرية: التحكيم (بلجنة الترقيات) وعنصر النشاط
// المجتمعي (بقائمة العناوين الخاصة). من غير academicActivities (مش على الاستمارة).
// باقي البنود shared زي ما هي.
const { Schema } = require("mongoose");

const awardsGrantsPatentsSchema = require("../../../subschemas/awardsGrantsPatents");
const scientificBodyMembershipSchema = require("../../../subschemas/scientificBodyMembership");
const conferenceParticipationSchema = require("../../../subschemas/conferenceParticipation");
const thesisSupervisionSchema = require("../../../subschemas/thesisSupervision");
const publicationEntrySchema = require("../../../subschemas/publicationEntry");
const fundedResearchSchema = require("../../../subschemas/fundedResearch");
const administrativePositionSchema = require("../../../subschemas/administrativePosition");
const reviewActivitiesSchema = require("./reviewActivities");
const communityActivityEntrySchema = require("./communityActivityEntry");

const scientificActivitySchema = new Schema(
  {
    awardsGrantsPatents: awardsGrantsPatentsSchema,
    scientificBodyMembership: scientificBodyMembershipSchema,
    conferenceParticipation: conferenceParticipationSchema,
    thesisSupervision: thesisSupervisionSchema,
    publishedWorks: [publicationEntrySchema],
    reviewActivities: reviewActivitiesSchema,
    fundedResearch: fundedResearchSchema,
    communityActivities: [communityActivityEntrySchema],
    administrativePositions: [administrativePositionSchema],
  },
  { _id: false },
);

module.exports = scientificActivitySchema;
