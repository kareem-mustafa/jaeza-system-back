// بنود النشاط العلمي والمجتمعي — القطاع العلمي (6 بنود، الرابع مدموج).
// البند الرابع (المؤلفات العلمية + الإشراف على الرسائل + التحكيم) مجموعة
// تحت academicActivities، وده موقعه الأساسي في الـpayload.
const { Schema } = require("mongoose");

const awardsGrantsPatentsSchema = require("./awardsGrantsPatents");
const scientificBodyMembershipSchema = require("./scientificBodyMembership");
const conferenceParticipationSchema = require("./conferenceParticipation");
const thesisSupervisionSchema = require("./thesisSupervision");
const publicationEntrySchema = require("./publicationEntry");
const reviewActivitiesSchema = require("./reviewActivities");
const fundedResearchSchema = require("./fundedResearch");
const communityActivityEntrySchema = require("./communityActivityEntry");
const administrativePositionSchema = require("./administrativePosition");

// البند المدموج (مؤلفات + إشراف + تحكيم) — بند واحد بحد أقصى 5 درجات في الاستمارة
const academicActivitiesSchema = new Schema(
  {
    thesisSupervision: thesisSupervisionSchema,
    publishedWorks: [publicationEntrySchema],
    reviewActivities: reviewActivitiesSchema,
  },
  { _id: false },
);

const scientificActivitySchema = new Schema(
  {
    awardsGrantsPatents: awardsGrantsPatentsSchema,
    scientificBodyMembership: scientificBodyMembershipSchema,
    conferenceParticipation: conferenceParticipationSchema,
    // الموقع الأساسي للبند المدموج (نفس شكل الواجهة الحالية)
    academicActivities: academicActivitiesSchema,
    // مواقع قديمة مقبولة توافقًا مع واجهات سابقة (لا تُعرض في form-rules)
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
