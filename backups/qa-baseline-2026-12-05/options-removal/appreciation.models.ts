/* ============================================================
   Appreciation - Model (جائزة الجامعة التقديرية — قطاع العلوم)
   المسار الأساسي: /appreciation/general/applications
   ============================================================ */

/* ============================================================
   Types
   ============================================================ */

/** حالات الطلب المطابقة للباك (enum): draft | pending | under_review | evaluated | finished */
export type AppreciationStatus =
  | 'draft'
  | 'pending'
  | 'under_review'
  | 'evaluated'
  | 'finished';

/** تصنيف WOS */
export type AppreciationQuartile = 'q1' | 'q2' | 'q3' | 'q4' | 'other';

/** نوع المؤلف العلمي */
export type AppreciationPublicationScope = 'international' | 'local' | 'chapter' | 'review';

/* ============================================================
   Interfaces
   ============================================================ */

export interface AppreciationAward {
  _id?: string;
  category?: string | { _id: string; title: string } | null;
  type?: string | { _id: string; title: string } | null;
  title?: string | null;
  description?: string;
  startDate?: string;
  endDate?: string;
  status?: string;
  isActive?: boolean;
}

export interface AppreciationAcademicRef {
  _id?: string;
  title?: string;
}

/** محكّم بعد التطبيع — للعرض في صفحة التفاصيل. */
export interface AppreciationJudgeView {
  id: string;
  name: string;
  email: string | null;
  scientificDegree: string | null;
  university: string | null;
  college: string | null;
  department: string | null;
}

/** خيار محكّم في نافذة التعيين. */
export interface AppreciationJudgeOption {
  id: string;
  fullName: string;
  email: string;
  scientificDegree: string | null;
  college: string | null;
  department: string | null;
}

export interface AppreciationApplicant {
  _id?: string;
  email?: string;
  fullName?: string;
  scientificDegree?: string | null;
  phoneNumber?: string;
  NID?: string;
  university?: AppreciationAcademicRef | null;
  college?: AppreciationAcademicRef | null;
  department?: AppreciationAcademicRef | null;
  [key: string]: any;
}

export interface AppreciationStatusHistoryItem {
  _id?: string;
  changedBy?: string;
  from?: string | null;
  to?: string;
  changedAt?: string;
}

/**
 * محكّم معيّن على الطلب.
 * تأتي `judgmentIds` في رد الـGET معبّأة (populated) ببيانات المستخدم كاملة،
 * وقد تكون سلسلة نصية (string) قبل التعبئة.
 */
export type AppreciationJudgeEntry = string | AppreciationApplicant;

export interface AppreciationInternationalPublishing {
  _id?: string;
  hIndex?: number;
  citations?: number;
  image?: string | null;
  pdf?: string | null;
}

export interface AppreciationAttachment {
  _id?: string;
  kind: 'research' | 'item';
  category: string;
  url: string;
  originalName: string;
  mimeType: string;
  isImage: boolean;
  createdAt?: string;
  journalEntryId?: string;
  entryIndex?: number;
  researchTitle?: string | null;
  itemType?: string | null;
  itemId?: string | null;
}

/* ============================================================
   Scientific Activity
   ============================================================ */

export interface AppreciationCountedItem {
  _id?: string;
  active?: boolean;
  count?: number;
  pdf?: string | null;
  image?: string | null;
}

export interface AppreciationAwardGrantPatentGroup {
  active?: boolean;
  award?: AppreciationCountedItem;
  grants?: AppreciationCountedItem;
  patents?: AppreciationCountedItem;
}

export interface AppreciationAwardsGrantsPatents {
  isGlobal?: AppreciationAwardGrantPatentGroup;
  isRegional?: AppreciationAwardGrantPatentGroup;
  isLocal?: AppreciationAwardGrantPatentGroup;
}

export interface AppreciationScientificBodyMembership {
  isInternational?: AppreciationCountedItem;
  isSpecial?: AppreciationCountedItem;
  isLocal?: AppreciationCountedItem;
}

export interface AppreciationConferenceParticipation {
  isInternationalConference?: AppreciationCountedItem;
  isLocalConference?: AppreciationCountedItem;
  isParticipatingConference?: AppreciationCountedItem;
}

export interface AppreciationThesisSupervision {
  isSupervised?: AppreciationCountedItem;
}

export interface AppreciationPublishedWork {
  _id?: string;
  scope?: AppreciationPublicationScope;
  pdf?: string | null;
  image?: string | null;
  link?: string;
  publishingHousesName?: string;
  publisherName?: string;
  publishYear?: number | null;
}

/** التحكيم في التقديرية يدعم أيضًا لجان الترقيات. */
export interface AppreciationReviewActivity {
  isInternational?: AppreciationCountedItem;
  isThesis?: AppreciationCountedItem;
  isBook?: AppreciationCountedItem;
  isPromotionCommittee?: AppreciationCountedItem;
}

export interface AppreciationFundedResearch {
  isMain?: AppreciationCountedItem;
  isParticipant?: AppreciationCountedItem;
  isCenterOrLab?: AppreciationCountedItem;
  isUni?: AppreciationCountedItem;
}

export interface AppreciationCommunityActivity {
  _id?: string;
  title?: string[];
  count?: number;
  pdf?: string | null;
  image?: string | null;
}

export interface AppreciationAdministrativePosition {
  _id?: string;
  title?: string[];
  pdf?: string | null;
  image?: string | null;
}

export interface AppreciationScientificActivity {
  awardsGrantsPatents?: AppreciationAwardsGrantsPatents;
  scientificBodyMembership?: AppreciationScientificBodyMembership;
  conferenceParticipation?: AppreciationConferenceParticipation;
  thesisSupervision?: AppreciationThesisSupervision;
  publishedWorks?: AppreciationPublishedWork[];
  reviewActivities?: AppreciationReviewActivity;
  fundedResearch?: AppreciationFundedResearch;
  communityActivities?: AppreciationCommunityActivity[];
  administrativePositions?: AppreciationAdministrativePosition[];
  [key: string]: any;
}

/* ============================================================
   Application (الطلب الكامل)
   ============================================================ */

export interface AppreciationJudgeProgress {
  judgeId: string | { _id?: string };
  status: string;
  statusLabel?: string | null;
  startedAt?: string | null;
  finishedAt?: string | null;
}

export interface AppreciationApplication {
  _id: string;
  referenceCode: string | null;
  awardId: AppreciationAward | string | null;
  applicantId: AppreciationApplicant | string | null;
  judgmentIds: AppreciationJudgeEntry[];
  judgmentsBy?: AppreciationJudgeEntry[];
  /** تقدّم كل محكّم (من الباك: not_started / started / finished). */
  judgeProgress?: AppreciationJudgeProgress[];
  status: AppreciationStatus;
  statusReason: string | null;
  statusHistory: AppreciationStatusHistoryItem[];
  statusBeforeGrievance: string | null;
  grievanceReason: string | null;
  grievanceAt: string | null;
  internationalPublishing: AppreciationInternationalPublishing;
  scientificActivity: AppreciationScientificActivity;
  createdAt: string;
  updatedAt: string;
  __v: number;
  finalAvgScore: number | null;
  effectiveStatus: string | null;
  attachments: AppreciationAttachment[];
}

/* ============================================================
   API Response Wrappers
   ============================================================ */

export interface AppreciationApiResponse<T> {
  success: boolean;
  data: T;
  message?: string;
}

export interface AppreciationDeleteResponse {
  success: boolean;
  message: string;
  data: AppreciationApplication | null;
}

/* ============================================================
   Service method payloads
   ============================================================ */

export interface AppreciationCreateParams {
  formData: FormData;
}

export interface AppreciationUpdateParams {
  id: string;
  formData: FormData;
}

export interface AppreciationStatusParams {
  applicationId: string;
  status: AppreciationStatus;
  reason?: string;
}

export interface AppreciationAssignJudgersParams {
  applicationId: string;
  judgeIds: string[];
  /** سبب استبدال محكّم (مطلوب في الباك لو فيه محكّم بيتشال من القائمة). */
  reason?: string;
}

/* ============================================================
   Judge Evaluation
   ============================================================ */

export interface AppreciationScoreField {
  [field: string]: number | undefined;
}

export interface AppreciationEvaluationInput {
  scipScore?: {
    hindexScore?: number;
    citationsScore?: number;
  };
  scientificActivity?: {
    awardsGrantsPatents?: number;
    scientificBodyMembership?: number;
    conferenceParticipation?: number;
    thesisSupervision?: number;
    publishedWorks?: number;
    reviewActivities?: number;
    fundedResearch?: number;
  };
  communityActivity?: {
    communityActivitySub?: number;
    administrativePositions?: number;
  };
}

export interface AppreciationMyEvaluation {
  evaluation?: AppreciationEvaluation | null;
  message?: string;
  application?: string;
}

export interface AppreciationEvaluationCriterion {
  path: string;
  label: string;
  max: number;
  hint: string;
}

export interface AppreciationEvaluationGroup {
  key: 'scipScore' | 'scientificActivity' | 'communityActivity';
  title: string;
  maxTotal: number;
  criteria: AppreciationEvaluationCriterion[];
}

export const APPRECIATION_EVALUATION_GROUPS: readonly AppreciationEvaluationGroup[] = [
  {
    key: 'scipScore',
    title: 'النشر العلمي الدولي',
    maxTotal: 40,
    criteria: [
      {
        path: 'hindexScore',
        label: 'درجة مؤشر هيرش (H-index)',
        max: 25,
        hint: 'نقطة لكل درجة h-index (بحد أقصى 25)',
      },
      {
        path: 'citationsScore',
        label: 'درجة الاقتباسات',
        max: 15,
        hint: 'نقطة لكل 100 اقتباس كامل (بحد أقصى 15)',
      },
    ],
  },
  {
    key: 'scientificActivity',
    title: 'النشاط العلمي',
    maxTotal: 40,
    criteria: [
      {
        path: 'awardsGrantsPatents',
        label: 'الجوائز والمنح وبراءات الاختراع',
        max: 5,
        hint: 'عالمي=2، إقليمي=1، محلي=0.5 (جوائز الجامعة غير محسوبة)',
      },
      {
        path: 'scientificBodyMembership',
        label: 'العضوية في الهيئات العلمية',
        max: 5,
        hint: 'هيئة تحرير Scopus/WOS=1، جمعية متخصصة=1، هيئة تحرير محلية=0.5',
      },
      {
        path: 'conferenceParticipation',
        label: 'المشاركة في المؤتمرات',
        max: 5,
        hint: 'مؤتمر دولي=1، محلي=0.5، تنظيم/رئاسة جلسة=0.5',
      },
      {
        path: 'thesisSupervision',
        label: 'الإشراف على الرسائل',
        max: 5,
        hint: 'نقطة لكل 3 رسائل (نقاط كاملة فقط)',
      },
      {
        path: 'publishedWorks',
        label: 'مؤلفات علمية تم نشرها في دور نشر دولية',
        max: 5,
        hint: 'دولي=2، محلي=1، فصل كتاب=0.5، مراجعة=0.5',
      },
      {
        path: 'reviewActivities',
        label: 'أنشطة التحكيم والمراجعة',
        max: 5,
        hint: '0.5 لكل مجلة/رسالة/كتاب/لجنة ترقيات',
      },
      {
        path: 'fundedResearch',
        label: 'الأبحاث الممولة',
        max: 10,
        hint: 'باحث رئيسي=1.5، مشارك=1، تمويل جامعي=0.5، مركز/معمل=2',
      },
    ],
  },
  {
    key: 'communityActivity',
    title: 'النشاط المجتمعي والمناصب الإدارية',
    maxTotal: 20,
    criteria: [
      {
        path: 'communityActivitySub',
        label: 'الأنشطة المجتمعية',
        max: 15,
        hint: 'نقطة لكل نشاط له ملف إثبات',
      },
      {
        path: 'administrativePositions',
        label: 'المناصب الإدارية',
        max: 5,
        hint: 'رئيس/نائب رئيس جامعة=5، عميد/وكيل كلية=4، رئيس قسم/مدير برنامج=3 — المجموع بحد أقصى 5',
      },
    ],
  },
];

/* ============================================================
   Scientific Activity — View Models
   ============================================================ */

export interface AppreciationActivityField {
  key: string;
  label: string;
  active: boolean;
  count: number | null;
  pdf: string | null;
}

export interface AppreciationActivityGroup {
  key: string;
  title: string;
  fields: AppreciationActivityField[];
}

/* ============================================================
   Evaluations
   ============================================================ */

export interface AppreciationScipScore {
  hindexScore?: number | null;
  citationsScore?: number | null;
  total?: number | null;
}

export interface AppreciationActivityScore {
  awardsGrantsPatents?: number | null;
  scientificBodyMembership?: number | null;
  conferenceParticipation?: number | null;
  thesisSupervision?: number | null;
  publishedWorks?: number | null;
  reviewActivities?: number | null;
  fundedResearch?: number | null;
  total?: number | null;
}

export interface AppreciationCommunityActivityScore {
  communityActivitySub?: number | null;
  administrativePositions?: number | null;
  total?: number | null;
}

export type AppreciationEvaluationStatus = 'قيد المراجعة' | 'مقبول' | 'مرفوض' | 'مستبدل';

export interface AppreciationSuggestedGrades {
  evaluation?: AppreciationEvaluationScores | null;
  scoreDetails?: AppreciationScoreDetail[] | null;
  limits?: Record<string, unknown> | null;
  status?: string | null;
  referenceCode?: string | null;
  finalAvgScore?: number | null;
}

export interface AppreciationEvaluationScores {
  scipScore?: AppreciationScipScore | null;
  scientificActivity?: AppreciationActivityScore | null;
  communityActivity?: AppreciationCommunityActivityScore | null;
  finalScore?: number | null;
}

export interface AppreciationEvaluation {
  _id?: string;
  awardId?: string | null;
  applicantId?: string | null;
  judgmentId?: AppreciationJudgeEntry | null;
  application?: string | null;
  evaluation?: AppreciationEvaluationScores | null;
  statusOfJudgment?: AppreciationEvaluationStatus | string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface AppreciationScoreDetail {
  key?: string;
  formula?: string;
  quantity?: number | null;
  pointsPerItem?: number | null;
  proof?: boolean | null;
  score?: number | null;
  limit?: number | null;
  label?: string;
  hint?: string;
  max?: number | null;
  suggested?: number | null;
  breakdown?: Record<string, number> | null;
}

export interface AppreciationEvaluationSummary {
  suggested?: {
    evaluation?: AppreciationEvaluationScores | null;
    scoreDetails?: AppreciationScoreDetail[] | null;
  } | null;
  finalAvgScore?: number | null;
  evaluationsCount?: number | null;
  countedEvaluations?: number | null;
  evaluations?: AppreciationEvaluation[] | null;
}

export interface AppreciationEvaluationsResponse {
  evaluations: AppreciationEvaluation[];
  summary: AppreciationEvaluationSummary;
}

/* ============================================================
   Evaluation View Model
   ============================================================ */

export interface AppreciationScipScoreView {
  hindexScore: number;
  citationsScore: number;
  total: number;
}

export interface AppreciationActivityScoreView {
  awardsGrantsPatents: number;
  scientificBodyMembership: number;
  conferenceParticipation: number;
  thesisSupervision: number;
  publishedWorks: number;
  reviewActivities: number;
  fundedResearch: number;
  total: number;
}

export interface AppreciationCommunityActivityScoreView {
  communityActivitySub: number;
  administrativePositions: number;
  total: number;
}

export interface AppreciationEvaluationView {
  ref: AppreciationEvaluation;
  id: string | null;
  judgeName: string;
  status: string;
  statusColor: string;
  hasScip: boolean;
  hasActivity: boolean;
  hasCommunity: boolean;
  scip: AppreciationScipScoreView;
  activity: AppreciationActivityScoreView;
  community: AppreciationCommunityActivityScoreView;
  finalScore: number | null;
  createdAt?: string;
  updatedAt?: string;
}

/* ============================================================
   Constants
   ============================================================ */

export const APPRECIATION_STATUS_LABELS: Record<AppreciationStatus, string> = {
  draft: 'مسودة',
  pending: 'معلّق',
  under_review: 'قيد المراجعة',
  evaluated: 'تم التقييم',
  finished: 'مُنجز',
};

export const APPRECIATION_STATUS_COLORS: Record<AppreciationStatus, string> = {
  draft: 'gray',
  pending: 'yellow',
  under_review: 'blue',
  evaluated: 'purple',
  finished: 'green',
};

export const APPRECIATION_PUBLICATION_SCOPES: AppreciationPublicationScope[] = [
  'international',
  'local',
  'chapter',
  'review',
];

export const APPRECIATION_PUBLICATION_SCOPE_LABELS: Record<AppreciationPublicationScope, string> = {
  international: 'كتاب منشور دولي',
  local: 'كتاب منشور محلي',
  chapter: 'فصل في كتاب',
  review: 'بحث مرجعي (Review)',
};

/** عنوان إضافي خاص بأنشطة التقديرية (غير موجود في القائمة المشتركة). */
export const APPRECIATION_EXTRA_COMMUNITY_TITLE = 'مشاركة في أعمال إنشائية';

export const APPRECIATION_ADMIN_POSITION_POINTS: Record<string, number> = {
  'رئيس جامعة': 5,
  'نائب رئيس جامعة': 5,
  'مناصب مرموقة خارج الجامعة': 5,
  'عميد كلية': 4,
  'وكيل كلية': 4,
  'رئيس قسم': 3,
  'مدير برنامج أكاديمي': 3,
};

export const MAX_APPRECIATION_PUBLISHED_WORKS = 100;
export const MAX_APPRECIATION_COMMUNITY_ACTIVITIES = 100;
export const MAX_APPRECIATION_ADMIN_POSITIONS = 100;

export const MAX_FILE_SIZE = 100 * 1024 * 1024;
export const ALLOWED_FILE_MIME_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
];

/* ============================================================
   Factories
   ============================================================ */

export const createBlankCountedItem = (): AppreciationCountedItem => ({
  _id: undefined,
  active: false,
  count: 0,
  pdf: null,
});

export const createBlankAwardGrantPatentGroup = (): AppreciationAwardGrantPatentGroup => ({
  active: false,
  award: createBlankCountedItem(),
  grants: createBlankCountedItem(),
  patents: createBlankCountedItem(),
});

export const createBlankPublishedWork = (): AppreciationPublishedWork => ({
  _id: undefined,
  scope: undefined,
  pdf: null,
  image: null,
  link: '',
  publishingHousesName: '',
  publisherName: '',
  publishYear: null,
});

export const createBlankInternationalPublishing = (): AppreciationInternationalPublishing => ({
  _id: undefined,
  hIndex: 0,
  citations: 0,
  image: null,
});

export const createBlankScientificActivity = (): AppreciationScientificActivity => ({
  awardsGrantsPatents: {
    isGlobal: createBlankAwardGrantPatentGroup(),
    isRegional: createBlankAwardGrantPatentGroup(),
    isLocal: createBlankAwardGrantPatentGroup(),
  },
  scientificBodyMembership: {
    isInternational: createBlankCountedItem(),
    isSpecial: createBlankCountedItem(),
    isLocal: createBlankCountedItem(),
  },
  conferenceParticipation: {
    isInternationalConference: createBlankCountedItem(),
    isLocalConference: createBlankCountedItem(),
    isParticipatingConference: createBlankCountedItem(),
  },
  thesisSupervision: { isSupervised: createBlankCountedItem() },
  publishedWorks: [],
  reviewActivities: {
    isInternational: createBlankCountedItem(),
    isThesis: createBlankCountedItem(),
    isBook: createBlankCountedItem(),
    isPromotionCommittee: createBlankCountedItem(),
  },
  fundedResearch: {
    isMain: createBlankCountedItem(),
    isParticipant: createBlankCountedItem(),
    isCenterOrLab: createBlankCountedItem(),
    isUni: createBlankCountedItem(),
  },
  communityActivities: [],
  administrativePositions: [],
});

export const createBlankAppreciationApplication = (): AppreciationApplication => ({
  _id: '',
  referenceCode: null,
  awardId: null,
  applicantId: null,
  judgmentIds: [],
  judgmentsBy: [],
  status: 'draft',
  statusReason: null,
  statusHistory: [],
  statusBeforeGrievance: null,
  grievanceReason: null,
  grievanceAt: null,
  internationalPublishing: createBlankInternationalPublishing(),
  scientificActivity: createBlankScientificActivity(),
  createdAt: '',
  updatedAt: '',
  __v: 0,
  finalAvgScore: null,
  effectiveStatus: null,
  attachments: [],
});
