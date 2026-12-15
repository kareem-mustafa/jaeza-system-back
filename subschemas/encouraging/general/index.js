const { Schema } = require("mongoose");

// المناصب الإدارية (شكل قديم — يُحوَّل لنشاط مجتمعي عند الحفظ) — القطاع العلمي.
const { ADMINISTRATIVE_POSITIONS } = require("../../../utils/encouraging/general/references");

const administrativePositionSchema = new Schema({
  _id: { type: Schema.Types.ObjectId, auto: true },
  title: [
    {
      type: String,
      enum: ADMINISTRATIVE_POSITIONS,
    },
  ],
  file: { type: String },
});

const itemFlagSchema = new Schema({
  _id: { type: Schema.Types.ObjectId, auto: true },
  active: { type: Boolean, default: false },
  count: { type: Number },
  file: { type: String },
});

// الجوائز والمنح وبراءات الاختراع — القطاع العلمي.

const globalScopeSchema = new Schema(
  {
    active: { type: Boolean, default: false },
    award: itemFlagSchema,
    grants: itemFlagSchema,
    patents: itemFlagSchema,
  },
  { _id: false },
);

const regionalScopeSchema = new Schema(
  {
    active: { type: Boolean, default: false },
    award: itemFlagSchema,
    grants: itemFlagSchema,
  },
  { _id: false },
);

const localScopeSchema = new Schema(
  {
    active: { type: Boolean, default: false },
    award: itemFlagSchema,
  },
  { _id: false },
);

const awardsGrantsPatentsSchema = new Schema(
  {
    isGlobal: globalScopeSchema,
    isRegional: regionalScopeSchema,
    isLocal: localScopeSchema,
  },
  { _id: false },
);

// عنصر نشاط مجتمعي/إداري واحد — القطاع العلمي.
const { COMMUNITY_ACTIVITY_TITLE_ENUM } = require("../../../utils/encouraging/general/references");

const communityActivitySchema = new Schema({
  _id: { type: Schema.Types.ObjectId, auto: true },
  title: [
    {
      type: String,
      enum: COMMUNITY_ACTIVITY_TITLE_ENUM,
    },
  ],
  count: { type: Number },
  file: { type: String },
});

// المشاركة في المؤتمرات الدولية أو ورش العمل — القطاع العلمي.

const conferenceParticipationSchema = new Schema(
  {
    isInternationalConference: itemFlagSchema,
    isLocalConference: itemFlagSchema,
    isOrganizing: itemFlagSchema,
  },
  { _id: false },
);

// المشروعات البحثية الممولة وإنشاء المراكز والمعامل البحثية — القطاع العلمي.

const fundedResearchSchema = new Schema(
  {
    isMain: itemFlagSchema,
    isParticipant: itemFlagSchema,
    isCenterOrLab: itemFlagSchema,
  },
  { _id: false },
);

// النشر العلمي الدولي — القطاع العلمي: H-index + الاقتباسات + مستند الإثبات.

const internationalPublishingSchema = new Schema({
  _id: { type: Schema.Types.ObjectId, auto: true },
  hIndex: { type: Number },
  citations: { type: Number },
  file: { type: String },
});

// بحث منشور في مجلة دولية (القطاع العلمي).

const internationalResearchSchema = new Schema(
  {
    journalTitle: { type: String },
    journalUrl: { type: String },
    researchTitle: { type: String },
    researchUrl: { type: String },
    journal_ISSN: { type: String },
    publishDate: { type: Date },
    pageCountFrom: { type: String },
    pageCountTo: { type: String },
    DOIFactor: { type: String },
    impactFactor: { type: Number },
    quartile: {
      type: String,
      enum: ["q1", "q2", "q3", "q4"],
    },
    researcherRole: {
      type: String,
      enum: ["sole_author", "corresponding_author", "co_author", "first_author", "other"],
    },
    isWosIndexed: { type: Boolean },
    file: { type: String },
    attachments: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: true },
);

const REQUIRED_FIELDS = [
  ["journalTitle", "يُرجى إدخال عنوان المجلة."],
  ["journalUrl", "يُرجى إدخال رابط المجلة."],
  ["researchTitle", "يُرجى إدخال عنوان البحث."],
  ["researchUrl", "يُرجى إدخال رابط البحث."],
  ["journal_ISSN", "يُرجى إدخال رقم المجلة."],
  ["publishDate", "يُرجى إدخال تاريخ النشر."],
  ["pageCountFrom", "يُرجى إدخال رقم الصفحة الابتدائية."],
  ["pageCountTo", "يُرجى إدخال رقم الصفحة النهائية."],
  ["DOIFactor", "يُرجى إدخال DOI."],
  ["impactFactor", "يُرجى إدخال معامل التأثير."],
  ["quartile", "يُرجى اختيار الربع."],
  ["researcherRole", "يُرجى اختيار دور الباحث."],
  ["isWosIndexed", "يُرجى تحديد ما إذا كانت المجلة مصنفة في Web of Science."],
];

const requiredUnlessDraft = function () {
  const parent = typeof this.parent === "function" ? this.parent() : null;
  return parent?.status !== "draft";
};

for (const [path, message] of REQUIRED_FIELDS) {
  internationalResearchSchema.path(path).required(requiredUnlessDraft, message);
}

// المؤلفات العلمية المنشورة بدور النشر للقطاع العام: file للملف وlink للرابط.

const publicationSchema = new Schema({
  _id: { type: Schema.Types.ObjectId, auto: true },
  scope: {
    type: String,
    enum: ["international", "local", "chapter", "review"],
  },
  file: { type: String },
  link: { type: String },
  publishingHousesName: { type: String },
  publisherName: { type: String },
  publishYear: { type: Number },
});

// التحكيم للمجلات العلمية المتخصصة والتحكيم الخارجي للرسائل وتحكيم الكتب — القطاع العلمي.

const reviewActivitiesSchema = new Schema(
  {
    isInternational: itemFlagSchema,
    isThesis: itemFlagSchema,
    isBook: itemFlagSchema,
  },
  { _id: false },
);

// الانضمام لهيئات النشر الدولية أو عضوية الجمعيات العلمية المتخصصة — القطاع العلمي.

const scientificBodyMembershipSchema = new Schema(
  {
    isInternational: itemFlagSchema,
    isSpecial: itemFlagSchema,
    isLocal: itemFlagSchema,
  },
  { _id: false },
);

// الإشراف على الرسائل العلمية (درجة لكل 3 رسائل) — القطاع العلمي.

const thesisSupervisionSchema = new Schema(
  {
    isSupervised: itemFlagSchema,
  },
  { _id: false },
);

// بنود النشاط العلمي والمجتمعي — القطاع العلمي (6 بنود، الرابع مدموج).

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

module.exports = {
  administrativePositionSchema,
  itemFlagSchema,
  awardsGrantsPatentsSchema,
  communityActivitySchema,
  conferenceParticipationSchema,
  fundedResearchSchema,
  internationalPublishingSchema,
  internationalResearchSchema,
  publicationSchema,
  reviewActivitiesSchema,
  scientificBodyMembershipSchema,
  thesisSupervisionSchema,
  scientificActivitySchema,
};
