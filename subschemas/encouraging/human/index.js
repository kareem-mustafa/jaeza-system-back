const { Schema } = require("mongoose");

//المناصب الادارية
const { ADMINISTRATIVE_POSITIONS } = require("../../../utils/encouraging/human/references");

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

// الجوائز والمنج وبراءات الاختراع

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

// تحقيق و ترجمة الكتب

const bookTranslationSchema = new Schema({
  _id: { type: Schema.Types.ObjectId, auto: true },
  title: { type: String },
  file: { type: String },
});

// عنصر نشاط مجتمعي واحد: النوع (من قائمة موحّدة) + العدّد + إثباته.
const { COMMUNITY_ACTIVITY_TITLE_ENUM } = require("../../../utils/encouraging/human/references");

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

//المشاركة فى المؤتمرات الدولية او ورش العمل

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

// بحث معتمد من المجلس الأعلى للجامعات (قطاع العلوم الإنسانية).

const councilResearchSchema = new Schema(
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
    councilRatingBand: {
      type: String,
      enum: ["7", "5-6", "3-4", "1-2"],
    },
    isSpecialized: { type: Boolean },
    file: { type: String },
    attachments: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: true },
);

const REQUIRED_FIELDS_COUNCIL_RESEARCH = [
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
  ["councilRatingBand", "يُرجى اختيار فئة المجلس الأعلى."],
  ["isSpecialized", "يُرجى تحديد ما إذا كانت المجلة متخصصة."],
];

const requiredUnlessDraftCouncilResearch = function () {
  const parent = typeof this.parent === "function" ? this.parent() : null;
  return parent?.status !== "draft";
};

for (const [path, message] of REQUIRED_FIELDS_COUNCIL_RESEARCH) {
  councilResearchSchema.path(path).required(requiredUnlessDraftCouncilResearch, message);
}

// الحصول على المشروعات الببحثية الممولة أو انشاء مراكز ومعامل بحثية بالجامعة

const fundedResearchSchema = new Schema(
  {
    isMain: itemFlagSchema,
    isParticipant: itemFlagSchema,
    isCenterOrLab: itemFlagSchema,
    isUni: itemFlagSchema,
  },
  { _id: false },
);

// بحث منشور في مجلة دولية (قطاع العلوم الإنسانية).

const internationalResearchSchema = new Schema(
  {
    journalTitle: { type: String },
    journalUrl: { type: String },
    researchTitle: { type: String },
    researchUrl: { type: String },
    publishDate: { type: Date },
    journal_ISSN: { type: String },
    pageCountFrom: { type: String },
    pageCountTo: { type: String },
    DOIFactor: { type: String },
    impactFactor: { type: Number },
    isSpecialized: { type: Boolean },
    quartile: {
      type: String,
      enum: ["q1", "q2", "q3", "q4"],
    },
    researcherRole: {
      type: String,
      enum: ["وحيد", "مراسل", "مشارك"],
    },
    isScopusIndexed: { type: Boolean },
    file: { type: String },
    attachments: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: true },
);

const REQUIRED_FIELDS_INTERNATIONAL_RESEARCH = [
  ["journalTitle", "يُرجى إدخال عنوان المجلة."],
  ["journalUrl", "يُرجى إدخال رابط المجلة."],
  ["researchTitle", "يُرجى إدخال عنوان البحث."],
  ["researchUrl", "يُرجى إدخال رابط البحث."],
  ["publishDate", "يُرجى إدخال تاريخ النشر."],
  ["journal_ISSN", "يُرجى إدخال رقم المجلة."],
  ["pageCountFrom", "يُرجى إدخال رقم الصفحة الابتدائية."],
  ["pageCountTo", "يُرجى إدخال رقم الصفحة النهائية."],
  ["DOIFactor", "يُرجى إدخال DOI."],
  ["impactFactor", "يُرجى إدخال معامل التأثير."],
  ["isSpecialized", "يُرجى تحديد ما إذا كانت المجلة متخصصة."],
  ["researcherRole", "يُرجى اختيار دور الباحث."],
  ["isScopusIndexed", "يُرجى تحديد ما إذا كان البحث مفهرسًا في Scopus."],
];

const requiredUnlessDraftInternationalResearch = function () {
  const parent = typeof this.parent === "function" ? this.parent() : null;
  return parent?.status !== "draft";
};

for (const [path, message] of REQUIRED_FIELDS_INTERNATIONAL_RESEARCH) {
  internationalResearchSchema.path(path).required(requiredUnlessDraftInternationalResearch, message);
}

internationalResearchSchema.path("quartile").required(function quartileForScopus() {
  const parent = typeof this.parent === "function" ? this.parent() : null;
  return parent?.status !== "draft" && this.isScopusIndexed === true;
}, "يُرجى اختيار الربع.");

//مؤلفات علمية تم نشرها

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

// التحكيم للمجلات العلمية المتخصصة والتحكيم الخارجى للرسائل العلنية وتحكيم الكتب المنشورة بدور نشر دولية والتحكيم للجان العلمية (الترقيات)

const reviewActivitiesSchema = new Schema(
  {
    isInternational: itemFlagSchema,
    isLocal: itemFlagSchema,
    isThesis: itemFlagSchema,
    isBook: itemFlagSchema,
    isPromotionCommittee: itemFlagSchema,
  },
  { _id: false },
);

//الانضمام لهيئات النشر الدولية او عضوية الجمعيات العلمية

const scientificBodyMembershipSchema = new Schema(
  {
    isInternational: itemFlagSchema,
    isSpecial: itemFlagSchema,
    isLocal: itemFlagSchema,
  },
  { _id: false },
);

// الإشراف على الرسائل العلمية

const thesisSupervisionSchema = new Schema(
  {
    isSupervised: itemFlagSchema,
  },
  { _id: false },
);

// الانشطة العلمية


const academicActivitiesSchema = new Schema(
  {
    thesisSupervision: thesisSupervisionSchema,
    publishedWorks: [publicationSchema],
    reviewActivities: reviewActivitiesSchema,
    bookTranslation: bookTranslationSchema,
    bookTranslations: [bookTranslationSchema],
  },
  { _id: false },
);

const scientificActivitySchema = new Schema(
  {
    awardsGrantsPatents: awardsGrantsPatentsSchema,
    scientificBodyMembership: scientificBodyMembershipSchema,
    conferenceParticipation: conferenceParticipationSchema,
    thesisSupervision: thesisSupervisionSchema,
    publishedWorks: [publicationSchema],
    reviewActivities: reviewActivitiesSchema,
    fundedResearch: fundedResearchSchema,
    academicActivities: academicActivitiesSchema,
    communityActivities: [communityActivitySchema],
    administrativePositions: [administrativePositionSchema],
  },
  { _id: false },
);

// بحث دولي للتقييم العلمي (قطاع العلوم الإنسانية): نفس بيانات البحث الدولي مع اختيار التصنيف.

const scientificInternationalResearchSchema = new Schema(
  {
    journalTitle: { type: String },
    journalUrl: { type: String },
    researchTitle: { type: String },
    researchUrl: { type: String },
    publishDate: { type: Date },
    journal_ISSN: { type: String },
    pageCountFrom: { type: String },
    pageCountTo: { type: String },
    DOIFactor: { type: String },
    impactFactor: { type: Number },
    isSpecialized: { type: Boolean },
    quartile: {
      type: String,
      enum: ["q1", "q2", "q3", "q4"],
    },
    researcherRole: {
      type: String,
      enum: ["وحيد", "مراسل", "مشارك"],
    },
    isScopusIndexed: { type: Boolean },
    classification: {
      type: String,
      enum: ["scopusWos", "council"],
    },
    councilRatingBand: {
      type: String,
      enum: ["1-3", "4-7"],
    },
    file: { type: String },
    attachments: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: true },
);

const REQUIRED_FIELDS_SCIENTIFIC_INTERNATIONAL_RESEARCH = [
  ["journalTitle", "يُرجى إدخال عنوان المجلة."],
  ["journalUrl", "يُرجى إدخال رابط المجلة."],
  ["researchTitle", "يُرجى إدخال عنوان البحث."],
  ["researchUrl", "يُرجى إدخال رابط البحث."],
  ["publishDate", "يُرجى إدخال تاريخ النشر."],
  ["journal_ISSN", "يُرجى إدخال رقم المجلة."],
  ["pageCountFrom", "يُرجى إدخال رقم الصفحة الابتدائية."],
  ["pageCountTo", "يُرجى إدخال رقم الصفحة النهائية."],
  ["DOIFactor", "يُرجى إدخال DOI."],
  ["impactFactor", "يُرجى إدخال معامل التأثير."],
  ["isSpecialized", "يُرجى تحديد ما إذا كانت المجلة متخصصة."],
  ["researcherRole", "يُرجى اختيار دور الباحث."],
  ["isScopusIndexed", "يُرجى تحديد ما إذا كان البحث مفهرسًا في Scopus."],
  ["classification", "يُرجى اختيار تصنيف البحث."],
];

const requiredUnlessDraftScientificInternationalResearch = function () {
  const parent = typeof this.parent === "function" ? this.parent() : null;
  return parent?.status !== "draft";
};

for (const [path, message] of REQUIRED_FIELDS_SCIENTIFIC_INTERNATIONAL_RESEARCH) {
  scientificInternationalResearchSchema.path(path).required(requiredUnlessDraftScientificInternationalResearch, message);
}

scientificInternationalResearchSchema.path("quartile").required(function quartileForScopus() {
  const parent = typeof this.parent === "function" ? this.parent() : null;
  return (
    parent?.status !== "draft" &&
    this.classification === "scopusWos" &&
    this.isScopusIndexed === true
  );
}, "يُرجى اختيار الربع.");

scientificInternationalResearchSchema.path("councilRatingBand").required(function councilBandForCouncil() {
  const parent = typeof this.parent === "function" ? this.parent() : null;
  return parent?.status !== "draft" && this.classification === "council";
}, "يُرجى اختيار فئة المجلس الأعلى.");

scientificInternationalResearchSchema.pre("validate", function () {
  if (this.classification === "scopusWos") this.councilRatingBand = undefined;
});

module.exports = {
  administrativePositionSchema,
  itemFlagSchema,
  awardsGrantsPatentsSchema,
  bookTranslationSchema,
  communityActivitySchema,
  conferenceParticipationSchema,
  councilResearchSchema,
  fundedResearchSchema,
  internationalResearchSchema,
  publicationSchema,
  reviewActivitiesSchema,
  scientificBodyMembershipSchema,
  thesisSupervisionSchema,
  scientificActivitySchema,
  scientificInternationalResearchSchema,
};
