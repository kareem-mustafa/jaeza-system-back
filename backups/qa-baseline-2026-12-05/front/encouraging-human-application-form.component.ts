import {
  Component,
  OnInit,
  OnDestroy,
  inject,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
} from '@angular/core';
import {
  FormBuilder,
  FormGroup,
  FormArray,
  AbstractControl,
  Validators,
} from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { Subject, takeUntil, finalize, of, firstValueFrom } from 'rxjs';
import { catchError } from 'rxjs/operators';

import { AuthService } from '../../core/services/auth.service';
import { HumanEncouragingService } from '../services/encouraging-human.service';
import { NotificationService } from '../../core/services/notification.service';
import { ConfirmationService } from '../../core/services/confirmation.service';
import { AttachmentPreviewService } from '../../core/services/attachment-preview.service';
import { FileService } from '../../core/services/attachment.service';
import {
  HumanEncouragingApplication,
  HumanEncouragingStatus,
  HumanQuartile,
  HumanResearcherRole,
  HumanCouncilRatingBand,
  HUMAN_RESEARCHER_ROLES,
  MAX_HUMAN_RESEARCH_ENTRIES,
  createBlankHumanCouncilEntry,
  createBlankHumanInternationalEntry,
  HUMAN_STATUS_LABELS,
} from '../models/encouraging-human.models';
import { FormRulesService } from '../../core/services/form-rules.service';
import { getComponentErrorMessage } from '../../core/utils/error-presentation';
import { parseFieldErrors } from '../../core/utils/field-errors';
import { humanizeValidationMessage } from '../../core/utils/backend-validation-errors';
import { User } from '../../core/models/auth';
import {
  humanDetailsRoute,
  humanListRoute,
  HumanRoleArea,
} from '../utils/encouraging-human-routes';
import { FormFieldError } from '../../core/services/form-rules.service';
import { toDateInputValue } from '../../core/utils/date-input';
import { awardKind } from '../../core/award-form/award-kinds.config';
import { researchEntriesErrors } from '../../core/award-form/research-requirements';
import { appendResearchEntries } from '../../core/award-form/research-form-data';
import { AwardDraftService } from '../../core/award-form/award-draft.service';

const AWARD_ID_STORAGE_KEY = 'active_award_id';
const OBJECT_ID_RE = /^[a-f0-9]{24}$/i;

/** إثبات محفوظ في الطلب (رابط من الباك إند أو ملف رُفع في الجلسة الحالية). */
interface SavedProof {
  name: string;
  url: string;
  id?: string;
  file?: File;
}

/** نماذج عرض فقط لصفحة المراجعة — لا تُستخدم في الإرسال أو التحقق. */
interface ReviewIdentityVm {
  name: string;
  initial: string;
  college: string;
  department: string;
  degree: string;
  university: string;
  email: string;
  phone: string;
}

interface ReviewFieldVm {
  key: string;
  label: string;
  value: string;
  chipText: string;
  ltr: boolean;
  tone: 'gold' | 'plain';
  order: number;
  /** رابط قابل للنقر إن كانت القيمة رابطًا. */
  href?: string;
}

interface ReviewPaperVm {
  title: string;
  meta: string[];
  chips: ReviewFieldVm[];
  fields: ReviewFieldVm[];
}

interface ReviewActivityEntryVm {
  label: string;
  detail: string;
  ltr: boolean;
}

interface ReviewActivityTileVm {
  id: string;
  title: string;
  count: number;
  entries: ReviewActivityEntryVm[];
}

interface ReviewSectionVm {
  id: string;
  formPath: string;
  title: string;
  icon: string;
  count: number;
  step: number;
  subStep: number | null;
  kind: 'research' | 'activities';
}

@Component({
  selector: 'app-encouraging-human-application-form',
  templateUrl: './encouraging-human-application-form.component.html',
  styleUrls: ['./encouraging-human-application-form.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HumanEncouragingApplicationFormComponent implements OnInit, OnDestroy {
  private readonly fb = inject(FormBuilder);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly authService = inject(AuthService);
  private readonly service = inject(HumanEncouragingService);
  private readonly notificationService = inject(NotificationService);
  private readonly confirmationService = inject(ConfirmationService);
  private readonly formRules = inject(FormRulesService);
  readonly rules = this.formRules;
  private readonly draftService = inject(AwardDraftService);
  private readonly previewService = inject(AttachmentPreviewService);
  private readonly fileService = inject(FileService);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly destroy$ = new Subject<void>();

  awardTitle = 'جائزة الجامعة التشجيعية';
  sectorName = 'العلوم الإنسانية والتربوية والتجارية';

  readonly kind = awardKind('encouragingHuman');

  /* عناوين القسمين الفرعيين للنشر — بصياغة الاستمارة الرسمية (Z2) */
  readonly councilResearchSectionTitle =
    'أبحاث منشورة في مجلات مقيّمة من المجلس الأعلى للجامعات';
  readonly internationalResearchSectionTitle =
    'أبحاث منشورة في مجلات دولية (Scopus / WOS)';

  readonly stepPublishingTitle = 'النشر العلمي الدولي';
  readonly stepScientificTitle = 'النشاط العلمي والمجتمعي';
  readonly stepAdministrativeTitle = 'الأنشطة المجتمعية والمناصب الإدارية';
  readonly stepReviewTitle = this.kind.steps[this.kind.steps.length - 1].title;

  /** بنود قسم ج) النشاط العلمي والمجتمعي — بالترتيب والصياغة الرسمية (Z2). */
  readonly activityItemsMeta: Array<{
    num: number;
    title: string;
    max: number;
    hint: string;
  }> = [
    {
      num: 1,
      title: 'الجوائز والمنح وبراءات الاختراع',
      max: 5,
      hint: 'دولي=2، إقليمي=1، محلي=0.5 (لا تُحتسب جوائز الجامعة للنشر العلمي)',
    },
    {
      num: 2,
      title: 'الانضمام لهيئات النشر الدولية وعضوية الجمعيات العلمية الدولية المتخصصة',
      max: 5,
      hint: 'هيئة تحرير مجلة دولية مفهرسة Scopus/WOS=1، جمعية علمية متخصصة=0.5',
    },
    {
      num: 3,
      title: 'المشاركة في المؤتمرات الدولية أو ورش العمل — آخر 5 سنوات',
      max: 10,
      hint: 'مؤتمر دولي بإلقاء بحث=1، محلي=0.5، تنظيم مؤتمر/ورشة أو رئاسة جلسات=0.5، معارض فنية=0.5',
    },
    {
      num: 4,
      title: 'الإشراف على الرسائل العلمية، مؤلفات الكتب، التحكيم في المجلات العلمية',
      max: 10,
      hint: 'رسالة=1، كتاب دولي=2، محلي/فصل=1، تحكيم دولي=1، محلي/رسالة/كتاب=0.5، لجان ترقيات=1، تحقيق وترجمة=3/كتاب',
    },
    {
      num: 5,
      title: 'المشروعات البحثية الممولة وإنشاء مراكز ومعامل بحثية',
      max: 5,
      hint: 'باحث رئيسي/مركز أو معمل=2، باحث مشارك=1، مشاركة في مشروع جامعي=0.5',
    },
    {
      num: 6,
      title: 'المشاركة في إعداد وتنفيذ البرامج الدراسية والأنشطة المجتمعية والإدارية والمناصب',
      max: 5,
      hint: 'أوزان الأنشطة والمناصب (رئيس جامعة/نائب/مرموقة=5، عميد/وكيل=4، رئيس قسم/مدير برنامج=3)',
    },
  ];

  activityItemMeta(num: number) {
    return this.activityItemsMeta.find((m) => m.num === num)!;
  }

  /** تسمية دور الباحث بصياغة الاستمارة الرسمية (القيمة المخزنة كما في الباك). */
  readonly researcherRoleDisplayLabels: Record<string, string> = {
    'وحيد': 'باحث وحيد',
    'مراسل': 'باحث مراسل',
    'مشارك': 'باحث مشارك',
  };

  researcherRoleLabelOf(role: string | null | undefined): string {
    const key = String(role || '').trim();
    return this.researcherRoleDisplayLabels[key] || key;
  }

  humanGroupByKey(key: string) {
    return this.humanGroups.find((g) => g.key === key)!;
  }

  isEditMode = false;
  applicationId: string | null = null;
  loading = false;
  saving = false;
  errorMessage = '';
  currentStep = 1;

  // ── صفحة الجوائز والإنجازات: حالة العرض (UI فقط، لا تؤثر على الـpayload) ──
  /** الحد الأقصى لعدد البند الواحد. */
  // لا حد أقصى لعدد عناصر القوائم/الأبحاث؛ حدود الدرجات تُطبَّق على الإجماليات فقط.
  readonly MAX_AWARD_COUNT = 9999;

  /** بحث وفلترة صفحة الجوائز. */
  awardSearch = '';
  awardFilter: 'all' | 'missing' | 'active' = 'all';

  /** شارة «تغييرات غير محفوظة». */
  isDirty = false;
  private suppressDirty = false;

  /** رسالة خطأ الرفع لكل مسار (تظهر تحت زرار الرفع بدل الرسالة العامة). */
  proofErrors: Record<string, string> = {};

  /** إشعار مؤقت أسفل الصفحة. */
  toast: { text: string } | null = null;
  private toastTimer: ReturnType<typeof setTimeout> | null = null;

  /** حالة طي/فتح الكاتيجوريات. */
  private catOverrides = new Map<string, boolean>();

  /** نطاقات الجوائز (نفس بنية الفورم التشجيعية). */
  readonly humanScopes = [
    {
      key: 'isGlobal',
      label: 'دولي',
      items: [
        { key: 'award', label: 'جائزة دولية' },
        { key: 'grants', label: 'منحة دولية' },
        { key: 'patents', label: 'براءة اختراع دولية' },
      ],
    },
    {
      key: 'isRegional',
      label: 'إقليمي',
      items: [
        { key: 'award', label: 'جائزة إقليمية' },
        { key: 'grants', label: 'منحة إقليمية' },
      ],
    },
    {
      key: 'isLocal',
      label: 'محلي',
      items: [{ key: 'award', label: 'جائزة محلية' }],
    },
  ];

  /** كاتيجوريات النشاط العلمي (بنفس أسماء الـformGroups الموجودة). */
  readonly humanGroups = [
    {
      key: 'scientificBodyMembership',
      title: 'الانضمام لهيئات النشر أو عضوية الجمعيات العلمية المتخصصة',
      icon: 'fa-solid fa-id-card',
      items: [
        { key: 'isInternational', label: 'هيئة تحرير مجلة دولية (Scopus/WOS)' },
        { key: 'isSpecial', label: 'جمعية علمية متخصصة' },
        { key: 'isLocal', label: 'هيئة محلية' },
      ],
    },
    {
      key: 'conferenceParticipation',
      title: 'المشاركة في المؤتمرات أو ورش العمل أو المعارف الفنية',
      icon: 'fa-solid fa-users',
      items: [
        { key: 'isInternationalConference', label: 'مؤتمر دولي' },
        { key: 'isLocalConference', label: 'مؤتمر محلي' },
        { key: 'isParticipatingConference', label: 'مشارك في مؤتمر' },
        { key: 'isInternationalArtsExhibition', label: 'معرض فني دولي' },
        { key: 'isLocalArtsExhibition', label: 'معرض فني محلي' },
      ],
    },
    {
      key: 'thesisSupervision',
      title: 'الإشراف على الرسائل العلمية',
      icon: 'fa-solid fa-graduation-cap',
      items: [{ key: 'isSupervised', label: 'الإشراف على رسائل علمية' }],
    },
    {
      key: 'reviewActivities',
      title: 'أعمال التحكيم العلمي',
      icon: 'fa-solid fa-scale-balanced',
      items: [
        { key: 'isInternational', label: 'تحكيم دوريات دولية مفهرسة' },
        { key: 'isLocal', label: 'تحكيم دوريات أو جهات محلية' },
        { key: 'isThesis', label: 'تحكيم رسائل علمية' },
        { key: 'isBook', label: 'تحكيم كتب علمية' },
        { key: 'isPromotionCommittee', label: 'التحكيم للجان العلمية (الترقيات)' },
      ],
    },
    {
      key: 'fundedResearch',
      title: 'المشروعات البحثية الممولة والمراكز والمعامل',
      icon: 'fa-solid fa-money-check-dollar',
      items: [
        { key: 'isMain', label: 'باحث رئيسي' },
        { key: 'isParticipant', label: 'مشارك' },
        { key: 'isCenterOrLab', label: 'مركز أو معمل' },
        { key: 'isUni', label: 'بحث جامعي' },
      ],
    },
  ];

  /** سجل بنود الجوائز: المسار النسبي + الاسم + الكاتيجوري. */
  readonly awardRows: { rel: string; label: string; cat: string }[] = [
    ...this.humanScopes.flatMap((s) =>
      s.items.map((i) => ({
        rel: `awardsGrantsPatents.${s.key}.${i.key}`,
        label: i.label,
        cat: 'awardsGrantsPatents',
      })),
    ),
    ...this.humanGroups.flatMap((g) =>
      g.items.map((i) => ({
        rel: `${g.key}.${i.key}`,
        label: i.label,
        cat: g.key,
      })),
    ),
  ];

  /** أوزان الدرجات للعرض فقط — تطابق حسابات الباك إند (ب1 وب2 سقفهما 5). */
  private static readonly SCORE_WEIGHTS: Record<string, number> = {
    'awardsGrantsPatents.isGlobal.award': 2,
    'awardsGrantsPatents.isGlobal.grants': 2,
    'awardsGrantsPatents.isGlobal.patents': 2,
    'awardsGrantsPatents.isRegional.award': 1,
    'awardsGrantsPatents.isRegional.grants': 1,
    'awardsGrantsPatents.isLocal.award': 0.5,
    'scientificBodyMembership.isInternational': 1,
    'scientificBodyMembership.isSpecial': 0.5,
    'scientificBodyMembership.isLocal': 0.5,
  };
  private static readonly SCORED_CATS = ['awardsGrantsPatents', 'scientificBodyMembership'];
  private static readonly SCORE_CAP = 5;

  // تقسيمة التشجيعية الرسمية: بيانات شخصية → النشر العلمي الدولي → النشاط العلمي
  // والمجتمعي (البنود 1–6 بما فيها المجتمعية والمناصب الإدارية) → المراجعة والتقديم.
  readonly STEPS = (() => {
    const s = this.kind.steps;
    const last = s[s.length - 1];
    return [
      { num: 1, label: s[0].title, icon: s[0].icon },
      { num: 2, label: this.stepPublishingTitle, icon: s[2].icon },
      { num: 3, label: this.stepScientificTitle, icon: s[3].icon },
      { num: 4, label: last.title, icon: last.icon },
    ];
  })();
  readonly TOTAL_STEPS = this.STEPS.length;

  readonly PUBLISHING_SUB_STEPS = [
    { num: 1, label: this.councilResearchSectionTitle, icon: this.kind.steps[1].icon },
    { num: 2, label: this.internationalResearchSectionTitle, icon: this.kind.steps[2].icon },
  ];
  publishingSubStep = 1;

  readonly enforceStepValidation = true;
  private attemptedGroups = new Set<string>();

  get MIN_ENTRIES(): number {
    return 0;
  }

  get MAX_ENTRIES(): number | null {
    // حد الباك لجائزة التشجيعية — القطاع الإنساني: 5 أبحاث قصوى
    return MAX_HUMAN_RESEARCH_ENTRIES;
  }

  readonly researcherRoles: HumanResearcherRole[] = [...HUMAN_RESEARCHER_ROLES];

  readonly quartiles: HumanQuartile[] = ['q1', 'q2', 'q3', 'q4'];

  readonly publicationScopes: Array<'international' | 'local' | 'chapter' | 'review'> = [
    'international',
    'local',
    'chapter',
    'review',
  ];

  readonly publicationScopeLabels: Record<string, string> = {
    international: 'كتاب منشور دولي',
    local: 'كتاب منشور محلي',
    chapter: 'فصل في كتاب',
    review: 'بحث مرجعي (Review)',
  };

  readonly MAX_PUBLISHED_WORKS: number | null = null;

  readonly councilRatingBands: { value: HumanCouncilRatingBand; label: string }[] = [
    { value: '7', label: '7' },
    { value: '5-6', label: '5-6' },
    { value: '3-4', label: '3-4' },
    { value: '1-2', label: '1-2' },
  ];

  /** الأنشطة المعتمدة بجدول الجائزة التشجيعية الإنسانية (قسم ج) —
   *  باقي العناوين في القواعد المشتركة مخصصة لجوائز أخرى فلا تظهر هنا. */
  readonly humanCommunityActivityTitles: ReadonlySet<string> = new Set([
    'المشاركة في إعداد وتنفيذ البرامج الدراسية',
    'المشاريع القومية',
    'برامج ذات مردود مجتمعي',
    'القوافل',
    'عضوية لجان علمية بالجامعة أو خارجها',
    'استشارات وخدمات مجتمعية',
    'الاشتراك في جمعيات خيرية ومنظمات المجتمع المدني',
    'مشاركة في أعمال إنسانية',
    'المشاركة في أعمال الجودة',
    'الأنشطة الجامعية',
    'مناصب إدارية',
  ]);

  private communityOptionsCache: { key: string; options: string[] } | null = null;

  get communityActivitiesOptions(): string[] {
    const allowed = this.humanCommunityActivityTitles;
    // قيم محفوظة من طلبات قديمة خارج القائمة المعتمدة تظهر كي لا ينكسر الاختيار عند التعديل
    const saved = this.form?.get('scientificActivity.communityActivities') as FormArray | null;
    const extras: string[] = [];
    saved?.controls.forEach((control) => {
      const title = String(control.get('title')?.value || '').trim();
      if (title && !allowed.has(title) && !extras.includes(title)) extras.push(title);
    });
    // نفس المرجع ما دامت القيم المحفوظة لم تتغير — حتى لا يُعاد بناء خيارات القائمة في كل كشف تغيير
    const key = extras.join('|');
    if (this.communityOptionsCache?.key === key) return this.communityOptionsCache.options;
    const options = [
      ...this.formRules.communityActivityTitles.filter((title) => allowed.has(title)),
      ...extras,
    ];
    this.communityOptionsCache = { key, options };
    return options;
  }

  get administrativePositionOptions(): string[] {
    return this.formRules.administrativePositions;
  }

  needsAdministrativePosition(title: string | null | undefined): boolean {
    const parent = this.formRules.administrativePositionParent;
    if (!parent) return false;
    return title === parent;
  }

  /**
   * نسخة تعمل على قائمة العناوين الكاملة (القيمة المختارة + العناوين المحفوظة).
   * مطابق للباك (validateAdministrativePositions): يُشترط المنصب الإداري فقط
   * عندما يقع نوع النشاط ضمن الأنشطة الإدارية («مناصب إدارية»).
   */
  needsAdministrativePositionFor(titles: string[]): boolean {
    const parent = this.formRules.administrativePositionParent;
    if (!parent) return false;
    return titles.includes(parent);
  }

  private firstValue(value: unknown): string {
    if (Array.isArray(value)) return String(value[0] ?? '');
    return value == null ? '' : String(value);
  }

  form!: FormGroup;

  currentUser: User | null = null;
  readonly roleArea: HumanRoleArea = this.resolveRoleArea();

  get isManagerEdit(): boolean {
    return this.roleArea === 'supervisor' || this.roleArea === 'admin';
  }

  /** وضع التعديل على طلب تم تقديمه (معلّق) — الحفظ يحافظ على الحالة ولا يُرجّعه لمسودة. */
  get isSubmittedEdit(): boolean {
    return this.isEditMode && this.currentStatus !== 'draft';
  }

  /** هل المستخدم الحالي هو صاحب الطلب المحمّل؟ (يُحدَّد عند التحميل — المحكّم ممكن يكون متقدمًا أيضًا) */
  private isOwnApplication = true;

  /** المحكّم المعيَّن يعدّل طلب متقدم آخر — الحفظ يحافظ على الحالة ولا يُقدّم الطلب. */
  get isJudgeExternalEdit(): boolean {
    return this.roleArea === 'judge' && this.isEditMode && !this.isOwnApplication;
  }

  private currentStatus: string = 'draft';

  backendErrors: Record<string, string> = {};
  backendHints: Record<string, string> = {};
  completionErrors: string[] = [];
  completionFields: Record<string, string> = {};

  submitAttempted = false;

  /** إقرار المتقدم بصحة البيانات قبل التقديم النهائي. */
  declarationAccepted = false;
  previewMode = false;

  get previewDescription(): string {
    return this.formRules.validationModes?.['draft']?.description || '';
  }

  togglePreviewMode(): void {
    this.previewMode = !this.previewMode;
    this.submitAttempted = false;
    this.attemptedGroups.clear();
    this.summaryErrors = [];
    this.completionErrors = [];
    this.errorMessage = '';
    this.cdr.markForCheck();
  }

  exitPreviewMode(): void {
    this.previewMode = false;
    this.submitAttempted = false;
    this.attemptedGroups.clear();
    this.summaryErrors = [];
    this.completionErrors = [];
    this.errorMessage = '';
    this.cdr.markForCheck();
  }

  get hasAwardId(): boolean {
    return !!this.normalizeAwardId(this.form.get('awardId')?.value);
  }

  /** أخطاء مسار «حفظ التعديلات» نفسه (saveManagerEdit) — بدون أخطاء الإرسال الإضافية. */
  private saveEditErrors(): FormFieldError[] {
    return [...this.validateHumanForm('submit'), ...this.activityValidationErrors];
  }

  /** زر «حفظ التعديلات»: يتفعّل فقط عندما يقبل مسار الحفظ نفس التحقق + الإقرار بصحة البيانات. */
  get canSaveEdit(): boolean {
    if (this.previewMode || this.saving || !this.hasAwardId) return false;
    if (!this.declarationAccepted) return false;
    return this.saveEditErrors().length === 0;
  }

  get canSubmitFinal(): boolean {
    if (this.previewMode || this.saving) return false;
    if (!this.hasAwardId) return false;
    if (!this.declarationAccepted) return false;
    if (this.publishedWorksProofErrors().length > 0) return false;
    return this.saveEditErrors().length === 0;
  }

  summaryErrors: FormFieldError[] = [];

  private resolveRoleArea(): HumanRoleArea {
    const area = this.route.snapshot.data?.['roleArea'];
    if (area === 'judge' || area === 'supervisor' || area === 'admin' || area === 'applicant') {
      return area;
    }
    const role = this.authService.getCurrentUser()?.role;
    if (role === 'judge' || role === 'supervisor' || role === 'admin') {
      return role;
    }
    return 'applicant';
  }

  constructor() {
    this.buildForm();
  }

  ngOnInit(): void {
    this.loadCurrentUser();

    this.route.queryParamMap.pipe(takeUntil(this.destroy$)).subscribe((qp) => {
      if (this.isEditMode) return;
      const awardId = qp.get('awardId');
      if (awardId && !this.hasAwardId) {
        const normalized = this.normalizeAwardId(awardId);
        if (normalized) {
          this.form.patchValue({ awardId: normalized }, { emitEvent: false });
          this.persistAwardId(normalized);
          this.cdr.markForCheck();
        }
      }
    });

    this.route.paramMap.pipe(takeUntil(this.destroy$)).subscribe((params) => {
      const id = params.get('id');
      if (id) {
        this.applicationId = id;
        this.isEditMode = true;
        this.loadApplication(id);
      }
    });

    this.resolveAwardId();
  }

  private readonly revealTimers = new Set<ReturnType<typeof setTimeout>>();

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.revealTimers.forEach((timer) => clearTimeout(timer));
    this.revealTimers.clear();
  }

  /* ============================================================
     awardId resolution (إصلاح VALIDATION_ERROR)
     ============================================================ */
  private resolveAwardId(): void {
    if (this.isEditMode) return;

    const sources = {
      query: this.route.snapshot.queryParamMap.get('awardId'),
      route: this.route.snapshot.paramMap.get('awardId'),
      data: this.route.snapshot.data?.['awardId'] as string | undefined,
      history:
        typeof history !== 'undefined'
          ? (history.state?.awardId as string | undefined)
          : undefined,
      storage: this.readStoredAwardId(),
    };

    const candidate =
      sources.query || sources.route || sources.data || sources.history || sources.storage || null;
    const normalized = this.normalizeAwardId(candidate);

    if (normalized) {
      this.form.patchValue({ awardId: normalized }, { emitEvent: false });
      this.persistAwardId(normalized);
    } else {
      console.warn('[awardId] لا يوجد معرّف صالح. المصادر:', sources);
    }
  }

  private normalizeAwardId(value: unknown): string | null {
    if (value == null) return null;
    const str = String(value).trim();
    if (!str) return null;
    // ObjectId = 24 hex
    return OBJECT_ID_RE.test(str) ? str.toLowerCase() : null;
  }

  private readStoredAwardId(): string | null {
    try {
      if (typeof sessionStorage !== 'undefined') {
        const v = sessionStorage.getItem(AWARD_ID_STORAGE_KEY);
        if (v) return v;
      }
      if (typeof localStorage !== 'undefined') {
        const v = localStorage.getItem(AWARD_ID_STORAGE_KEY);
        if (v) return v;
      }
    } catch {
      /* ignore */
    }
    return null;
  }

  private persistAwardId(id: string): void {
    try {
      if (typeof sessionStorage !== 'undefined') sessionStorage.setItem(AWARD_ID_STORAGE_KEY, id);
    } catch {
      /* ignore */
    }
  }

  private clearStoredAwardId(): void {
    try {
      if (typeof sessionStorage !== 'undefined') sessionStorage.removeItem(AWARD_ID_STORAGE_KEY);
      if (typeof localStorage !== 'undefined') localStorage.removeItem(AWARD_ID_STORAGE_KEY);
    } catch {
      /* ignore */
    }
  }

  /* ============================================================
     buildForm
     ============================================================ */
  private buildForm(): void {
    this.form = this.fb.group({
      awardId: [null, this.formRules.validators('encouragingHuman', 'awardId')],
      status: ['draft', this.formRules.validators('encouragingHuman', 'status')],

      personalData: this.fb.group({
        fullName: [''],
        email: [''],
        scientificDegree: [''],
        phoneNumber: [''],
        university: [''],
        college: [''],
        department: [''],
      }),

      councilApprovedResearch: this.fb.array([]),
      internationalResearchEvaluation: this.fb.array([]),

      // internationalPublishing حُذف من استمارة هذه الجائزة في الباك — لا يُبنى ولا يُرسَل.

      scientificActivity: this.buildScientificActivityGroup(),
    });

    if (this.entries.length === 0) this.addEntry();
    if (this.councilEntries.length === 0) this.addCouncilEntry();

    this.wireActivityToggles();
    this.wireDirtyTracking();
  }

  private buildScientificActivityGroup(): FormGroup {
    return this.fb.group({
      awardsGrantsPatents: this.fb.group({
        isGlobal: this.fb.group({
          active: [false],
          award: this.fb.group({ active: [false], count: [0] }),
          grants: this.fb.group({ active: [false], count: [0] }),
          patents: this.fb.group({ active: [false], count: [0] }),
        }),
        isRegional: this.fb.group({
          active: [false],
          award: this.fb.group({ active: [false], count: [0] }),
          grants: this.fb.group({ active: [false], count: [0] }),
        }),
        isLocal: this.fb.group({
          active: [false],
          award: this.fb.group({ active: [false], count: [0] }),
        }),
      }),
      scientificBodyMembership: this.fb.group({
        isInternational: this.fb.group({ active: [false], count: [0] }),
        isSpecial: this.fb.group({ active: [false], count: [0] }),
        isLocal: this.fb.group({ active: [false], count: [0] }),
      }),
      conferenceParticipation: this.fb.group({
        isInternationalConference: this.fb.group({ active: [false], count: [0] }),
        isLocalConference: this.fb.group({ active: [false], count: [0] }),
        isParticipatingConference: this.fb.group({ active: [false], count: [0] }),
        isInternationalArtsExhibition: this.fb.group({ active: [false], count: [0] }),
        isLocalArtsExhibition: this.fb.group({ active: [false], count: [0] }),
      }),
      thesisSupervision: this.fb.group({
        isSupervised: this.fb.group({ active: [false], count: [0] }),
      }),
      reviewActivities: this.fb.group({
        isInternational: this.fb.group({ active: [false], count: [0] }),
        isLocal: this.fb.group({ active: [false], count: [0] }),
        isThesis: this.fb.group({ active: [false], count: [0] }),
        isBook: this.fb.group({ active: [false], count: [0] }),
        isPromotionCommittee: this.fb.group({ active: [false], count: [0] }),
      }),
      fundedResearch: this.fb.group({
        isMain: this.fb.group({ active: [false], count: [0] }),
        isParticipant: this.fb.group({ active: [false], count: [0] }),
        isCenterOrLab: this.fb.group({ active: [false], count: [0] }),
        isUni: this.fb.group({ active: [false], count: [0] }),
      }),
      publishedWorks: this.fb.array([]),
      academicActivities: this.fb.group({
        bookTranslations: this.fb.array([]),
      }),
      communityActivities: this.fb.array([]),
    });
  }

  /* ============================================================
     Community activities
     ============================================================ */
  /**
   * عناوين إضافية محفوظة لكل نشاط مجتمعي (بعد العنوان الأول).
   * القائمة في الـUI تسمح باختيار عنوان واحد، لكن الطلب المحفوظ قد يحتوي
   * أكثر من عنوان — تُحفظ هنا ولا تُفقد عند الحفظ.
   */
  private communityExtraTitles = new Map<number, string[]>();

  private createCommunityActivityGroup(value: any = {}): FormGroup {
    return this.fb.group({
      _id: [value._id || null],
      title: [this.firstValue(value.title)],
      administrativePosition: [value.administrativePosition || ''],
      count: [value.count ?? 1],
    });
  }

  get communityActivities(): FormArray {
    return this.form.get('scientificActivity.communityActivities') as FormArray;
  }

  addCommunityActivity(): void {
    this.communityActivities.push(this.createCommunityActivityGroup());
    this.cdr.markForCheck();
  }

  removeCommunityActivity(index: number): void {
    if (index >= 0 && index < this.communityActivities.length) {
      this.communityActivities.removeAt(index);
      this.shiftProofRows('communityActivities', index);
      this.shiftCommunityExtraTitles(index);
      this.cdr.markForCheck();
    }
  }

  /** إزاحة العناوين الإضافية بعد حذف نشاط حتى تبقى متطابقة مع فهارس الصفوف. */
  private shiftCommunityExtraTitles(removed: number): void {
    const next = new Map<number, string[]>();
    this.communityExtraTitles.forEach((titles, idx) => {
      if (idx === removed) return;
      next.set(idx > removed ? idx - 1 : idx, titles);
    });
    this.communityExtraTitles = next;
  }

  /** كل عناوين نشاط مجتمعي: قيمة القائمة + العناوين الإضافية المحفوظة. */
  private communityActivityTitlesFor(idx: number, row: any): string[] {
    const formTitle = String(this.firstValue(row?.title) || '').trim();
    const extras = (this.communityExtraTitles.get(idx) || [])
      .map((t) => String(t || '').trim())
      .filter(Boolean);
    const merged = formTitle ? [formTitle, ...extras] : extras;
    return Array.from(new Set(merged));
  }

  /* ============================================================
     Published works
     ============================================================ */
  get publishedWorks(): FormArray {
    return this.scientificActivityGroup.get('publishedWorks') as FormArray;
  }

  private createPublishedWorkGroup(w: any = {}): FormGroup {
    return this.fb.group({
      _id: [w._id || null],
      scope: [w.scope || ''],
      link: [w.link || w.url || ''],
      publishingHousesName: [w.publishingHousesName || w.publisher || ''],
      publisherName: [w.publisherName || ''],
      publishYear: [w.publishYear ?? w.year ?? null],
    });
  }

  addPublishedWork(): void {
    if (this.MAX_PUBLISHED_WORKS != null && this.publishedWorks.length >= this.MAX_PUBLISHED_WORKS) return;
    this.publishedWorks.push(this.createPublishedWorkGroup());
    this.cdr.markForCheck();
  }

  removePublishedWork(i: number): void {
    if (i >= 0 && i < this.publishedWorks.length) {
      this.publishedWorks.removeAt(i);
      this.shiftProofRows('publishedWorks', i);
      this.cdr.markForCheck();
    }
  }

  publicationScopeLabel(value: unknown): string {
    return this.publicationScopeLabels[String(value || '')] || '—';
  }

  /* ============================================================
     تحقيق وترجمة الكتب — scientificActivity.academicActivities.bookTranslations
     العنوان ومستند الإثبات مطلوبان عند التقديم؛ لا يوجد حقل عدّاد لأن
     كل ترجمة تُحسب ثلاث درجات وفق الاستمارة الرسمية.
     ============================================================ */
  get bookTranslations(): FormArray {
    return this.scientificActivityGroup.get('academicActivities.bookTranslations') as FormArray;
  }

  private createTranslationWorkGroup(t: any = {}): FormGroup {
    return this.fb.group({
      _id: [t._id || null],
      title: [t.title || ''],
    });
  }

  addTranslationWork(): void {
    this.bookTranslations.push(this.createTranslationWorkGroup());
    this.cdr.markForCheck();
  }

  removeTranslationWork(i: number): void {
    if (i >= 0 && i < this.bookTranslations.length) {
      this.bookTranslations.removeAt(i);
      this.shiftProofRows('academicActivities.bookTranslations', i);
      this.cdr.markForCheck();
    }
  }

  hasAnyActivity(): boolean {
    const sa = this.scientificActivityGroup.value;
    if (this.communityActivities.length > 0) return true;
    if (this.publishedWorks.length > 0) return true;
    if (this.bookTranslations.length > 0) return true;

    if (sa.awardsGrantsPatents?.isGlobal?.active) return true;
    if (sa.awardsGrantsPatents?.isRegional?.active) return true;
    if (sa.awardsGrantsPatents?.isLocal?.active) return true;
    if (sa.scientificBodyMembership?.isInternational?.active) return true;
    if (sa.conferenceParticipation?.isInternationalConference?.active) return true;
    if (sa.thesisSupervision?.isSupervised?.active) return true;
    if (Object.values(sa.reviewActivities || {}).some((item: any) => item?.active)) return true;
    if (Object.values(sa.fundedResearch || {}).some((item: any) => item?.active)) return true;

    return false;
  }

  /* ============================================================
     Research entries
     ============================================================ */
  get entries(): FormArray {
    return this.form.get('internationalResearchEvaluation') as FormArray;
  }

  get councilEntries(): FormArray {
    return this.form.get('councilApprovedResearch') as FormArray;
  }

  getEntryGroup(index: number): FormGroup {
    return this.entries.at(index) as FormGroup;
  }

  getCouncilEntryGroup(index: number): FormGroup {
    return this.councilEntries.at(index) as FormGroup;
  }

  private openEntries = new Set<number>([0]);

  isEntryOpen(i: number): boolean {
    return this.openEntries.has(i);
  }
  toggleEntry(i: number): void {
    if (this.openEntries.has(i)) this.openEntries.delete(i);
    else this.openEntries.add(i);
    this.cdr.markForCheck();
  }
  openAllEntries(): void {
    this.entries.controls.forEach((_, i) => this.openEntries.add(i));
    this.cdr.markForCheck();
  }
  collapseAllEntries(): void {
    this.openEntries.clear();
    this.cdr.markForCheck();
  }
  get allEntriesOpen(): boolean {
    return this.entries.length > 0 && this.openEntries.size === this.entries.length;
  }

  private openCouncilEntries = new Set<number>([0]);

  isCouncilOpen(i: number): boolean {
    return this.openCouncilEntries.has(i);
  }
  toggleCouncilEntry(i: number): void {
    if (this.openCouncilEntries.has(i)) this.openCouncilEntries.delete(i);
    else this.openCouncilEntries.add(i);
    this.cdr.markForCheck();
  }
  openAllCouncil(): void {
    this.councilEntries.controls.forEach((_, i) => this.openCouncilEntries.add(i));
    this.cdr.markForCheck();
  }
  collapseAllCouncil(): void {
    this.openCouncilEntries.clear();
    this.cdr.markForCheck();
  }
  get allCouncilOpen(): boolean {
    return (
      this.councilEntries.length > 0 && this.openCouncilEntries.size === this.councilEntries.length
    );
  }

  private entrySummaryOf(g: FormGroup): string {
    const title = String(g.get('researchTitle')?.value || '').trim();
    const journal = String(g.get('journalTitle')?.value || '').trim();
    if (title && journal) return `${title} — ${journal}`;
    if (title) return title;
    if (journal) return journal;
    return 'لم يتم إدخال بيانات البحث بعد';
  }

  getEntrySummary(i: number): string {
    return this.entrySummaryOf(this.getEntryGroup(i));
  }
  getCouncilEntrySummary(i: number): string {
    return this.entrySummaryOf(this.getCouncilEntryGroup(i));
  }

  /** الحقول المطلوبة في بطاقة الأبحاث الدولية — مطابقة لقواعد researchEntriesErrors. */
  private static readonly INTERNATIONAL_REQUIRED_FIELDS = [
    'researchTitle',
    'researchUrl',
    'journalTitle',
    'journalUrl',
    'journal_ISSN',
    'impactFactor',
    'pageCountFrom',
    'pageCountTo',
    'DOIFactor',
    'publishDate',
    'researcherRole',
  ];

  /** الحقول المطلوبة في بطاقة أبحاث المجلس — مطابقة لقواعد researchEntriesErrors. */
  private static readonly COUNCIL_REQUIRED_FIELDS = [
    'researchTitle',
    'researchUrl',
    'journalTitle',
    'journalUrl',
    'journal_ISSN',
    'impactFactor',
    'pageCountFrom',
    'pageCountTo',
    'DOIFactor',
    'publishDate',
    'councilRatingBand',
  ];

  private entryStatusOf(
    g: FormGroup,
    requiredFields: readonly string[],
  ): 'empty' | 'partial' | 'complete' {
    const filled = requiredFields.filter((name) => {
      const v = g.get(name)?.value;
      return v !== null && v !== undefined && String(v).trim() !== '';
    }).length;
    if (filled === 0) return 'empty';
    return filled === requiredFields.length ? 'complete' : 'partial';
  }

  getEntryStatus(i: number): 'empty' | 'partial' | 'complete' {
    return this.entryStatusOf(
      this.getEntryGroup(i),
      HumanEncouragingApplicationFormComponent.INTERNATIONAL_REQUIRED_FIELDS,
    );
  }
  getCouncilEntryStatus(i: number): 'empty' | 'partial' | 'complete' {
    return this.entryStatusOf(
      this.getCouncilEntryGroup(i),
      HumanEncouragingApplicationFormComponent.COUNCIL_REQUIRED_FIELDS,
    );
  }

  getEntryStatusLabel(i: number): string {
    switch (this.getEntryStatus(i)) {
      case 'complete':
        return 'مكتمل';
      case 'partial':
        return 'غير مكتمل';
      default:
        return 'فارغ';
    }
  }
  getCouncilEntryStatusLabel(i: number): string {
    switch (this.getCouncilEntryStatus(i)) {
      case 'complete':
        return 'مكتمل';
      case 'partial':
        return 'غير مكتمل';
      default:
        return 'فارغ';
    }
  }
  getEntryStatusColor(i: number): string {
    switch (this.getEntryStatus(i)) {
      case 'complete':
        return 'green';
      case 'partial':
        return 'yellow';
      default:
        return 'gray';
    }
  }
  getCouncilEntryStatusColor(i: number): string {
    switch (this.getCouncilEntryStatus(i)) {
      case 'complete':
        return 'green';
      case 'partial':
        return 'yellow';
      default:
        return 'gray';
    }
  }

  get personalDataGroup(): FormGroup {
    return this.form.get('personalData') as FormGroup;
  }

  /** سطر «الدرجة · الكلية · الجامعة» في ترويسة بطاقة البيانات الشخصية. */
  get personalTitleParts(): string[] {
    const g = this.personalDataGroup;
    return [
      g.get('scientificDegree')?.value,
      g.get('college')?.value,
      g.get('university')?.value,
    ]
      .map((v) => String(v || '').trim())
      .filter((v) => !!v);
  }
  get scientificActivityGroup(): FormGroup {
    return this.form.get('scientificActivity') as FormGroup;
  }

  private loadCurrentUser(): void {
    this.currentUser = this.authService.getCurrentUser();
    if (this.currentUser) {
      this.prefillPersonalData();
    }
  }

  private prefillPersonalData(): void {
    const u = this.currentUser!;
    this.patchQuietly(() =>
      this.personalDataGroup.patchValue(
        {
          fullName: u.fullName || '',
          email: u.email || '',
          scientificDegree: u.scientificDegree || '',
          phoneNumber: u.phoneNumber || '',
          university: u.university?.title || '',
          college: u.college?.title || '',
          department: u.department?.title || '',
        },
        { emitEvent: false },
      ),
    );
  }

  /* ============================================================
     التنقل + التحقق
     ============================================================ */
  private get stepValidationActive(): boolean {
    return this.enforceStepValidation && !this.previewMode && !this.isManagerEdit;
  }

  private groupForPath(path: string): string {
    const p = String(path || '');
    if (p.startsWith('councilApprovedResearch')) return 'council';
    if (p.startsWith('internationalResearchEvaluation')) return 'international';
    if (p.startsWith('scientificActivity.communityActivities')) return 'administrative';
    if (p.startsWith('scientificActivity')) return 'scientific';
    return 'personal';
  }

  private markAttempted(errors: FormFieldError[]): void {
    errors.forEach((e) => this.attemptedGroups.add(this.groupForPath(e.path)));
  }

  showGroupErrors(group: string): boolean {
    return !this.previewMode && (this.submitAttempted || this.attemptedGroups.has(group));
  }

  get showErrorSummary(): boolean {
    return (
      !this.loading &&
      !this.previewMode &&
      this.summaryErrors.length > 0 &&
      (this.submitAttempted || this.attemptedGroups.size > 0)
    );
  }

  /**
   * الأخطاء المانعة للتقدّم:
   * - awardId يُفحص عند الحفظ/التقديم فقط.
   * - أبحاث المجلس + الأبحاث الدولية: كلاهما عليه تحقق (تم إرجاعه).
   * - الأنشطة: عليها تحقق.
   * - إثبات المؤلفات العلمية فقط (validateRequiredActivityFiles في الباك) —
   *   بنود ب1/ب2 لا يشترط الباك لها إثباتًا.
   */
  private blockingErrors(): FormFieldError[] {
    const proofErrors = this.submitAttempted ? this.publishedWorksProofErrors() : [];
    return [
      ...this.validateHumanForm('submit'),
      ...this.activityValidationErrors,
      ...proofErrors,
    ].filter((e) => e.path !== 'awardId');
  }

  private firstInvalidStep(): number | null {
    const steps = this.blockingErrors().map((e) => this.stepForPath(e.path) ?? 1);
    return steps.length ? Math.min(...steps) : null;
  }

  get maxReachableStep(): number {
    if (!this.stepValidationActive) return this.TOTAL_STEPS;
    return this.firstInvalidStep() ?? this.TOTAL_STEPS;
  }

  get maxReachableSubStep(): number {
    if (!this.stepValidationActive) return 2;
    // الانتقال من sub-step 1 (مجلس) لـ sub-step 2 (دولية) يتحقق من أخطاء المجلس فقط
    return this.blockingErrors().some((e) => this.groupForPath(e.path) === 'council') ? 1 : 2;
  }

  private reportErrors(errors: FormFieldError[]): void {
    this.markAttempted(errors);
    this.applyRuleErrors(errors);
  }

  goToSubStep(n: number): void {
    if (n !== 1 && n !== 2) return;
    // لو بنتقدّم من 1 لـ 2، نتحقق من أخطاء المجلس فقط (الدولية رجع لها التحقق لكن
    // المستخدم مش هيشوفها إلا لو حاول يخرج من الخطوة 2 كاملة)
    if (n > this.publishingSubStep && this.stepValidationActive) {
      const councilErrs = this.blockingErrors().filter((e) => this.groupForPath(e.path) === 'council');
      if (councilErrs.length) {
        this.reportErrors(councilErrs);
        return;
      }
    }
    this.publishingSubStep = n;
    if (!this.submitAttempted) this.summaryErrors = [];
    this.scrollToTop();
    this.cdr.markForCheck();
  }

  goToStep(step: number): void {
    if (step < 1 || step > this.TOTAL_STEPS) return;

    if (step > this.currentStep && this.stepValidationActive) {
      const bad = this.firstInvalidStep();
      if (bad !== null && step > bad) {
        this.reportErrors(
          this.blockingErrors().filter((e) => (this.stepForPath(e.path) ?? 1) === bad),
        );
        return;
      }
    }

    if (step === 2 && this.currentStep !== 2) {
      this.publishingSubStep = step > this.currentStep ? 1 : 2;
    }
    if (!this.submitAttempted) this.summaryErrors = [];
    this.currentStep = step;
    this.scrollToTop();
    this.cdr.markForCheck();
  }

  nextStep(): void {
    if (this.currentStep === 2 && this.publishingSubStep === 1) {
      this.goToSubStep(2);
      return;
    }
    if (this.currentStep < this.TOTAL_STEPS) this.goToStep(this.currentStep + 1);
  }

  prevStep(): void {
    if (this.currentStep === 2 && this.publishingSubStep === 2) {
      this.goToSubStep(1);
      return;
    }
    if (this.currentStep > 1) this.goToStep(this.currentStep - 1);
  }

  /**
   * تحقق الـform:
   * - awardId مطلوب عند submit
   * - أبحاث المجلس: تحقق كامل
   * - الأبحاث الدولية: تحقق كامل (تم إرجاعه)
   */
  private validateHumanForm(mode: 'draft' | 'submit'): FormFieldError[] {
    const errors: FormFieldError[] = [];
    const requireRequired = mode === 'submit';

    const push = (path: string, label: string, message: string, hint = ''): void => {
      errors.push({ key: path, path, label, message, hint });
    };

    if (requireRequired && !this.hasAwardId) {
      push('awardId', 'الجائزة', 'الجائزة مطلوبة');
    }

    if (!requireRequired) return errors;

    // مطابق للباك (AT_LEAST_ONE_ENTRY): بحث واحد على الأقل عبر القائمتين معًا عند التقديم.
    if (this.councilEntries.length + this.entries.length === 0) {
      push(
        'internationalResearchEvaluation',
        'الأبحاث',
        'يُرجى إضافة بحث واحد على الأقل قبل تقديم الطلب.',
      );
    }

    const councilErrors = researchEntriesErrors(this.councilEntries, this.kind.research.council);
    const internationalErrors = researchEntriesErrors(this.entries, this.kind.research.international, {
      includeAuthors: false,
    });

    errors.push(...councilErrors, ...internationalErrors);

    return errors;
  }

  private controlForPath(path: string): AbstractControl | null {
    return this.form.get(path);
  }

  private isErrorVisible(path: string): boolean {
    return (
      this.submitAttempted ||
      this.attemptedGroups.has(this.groupForPath(path)) ||
      !!this.controlForPath(path)?.touched
    );
  }

  private ruleErrorFor(path: string): FormFieldError | undefined {
    return this.validateHumanForm('submit').find((err) => err.path === path);
  }

  private loadApplication(id: string): void {
    this.loading = true;
    this.errorMessage = '';

    this.service
      .getApplication(id)
      .pipe(
        takeUntil(this.destroy$),
        finalize(() => {
          this.loading = false;
          this.cdr.markForCheck();
        }),
        catchError((err) => {
          this.errorMessage = getComponentErrorMessage(err, 'فشل تحميل الطلب للتعديل');
          this.cdr.markForCheck();
          return of(null);
        }),
      )
      .subscribe((app: HumanEncouragingApplication | null) => {
        if (!app) return;
        this.patchApplication(app);
      });
  }

  private patchApplication(app: HumanEncouragingApplication): void {
    this.currentStatus = app.status;

    // هل المستخدم الحالي هو صاحب الطلب؟ (المحكّم ممكن يكون متقدمًا أيضًا)
    const applicantRef = (app as unknown as { applicantId?: unknown }).applicantId;
    const applicantId =
      typeof applicantRef === 'string'
        ? applicantRef
        : (applicantRef as { _id?: string } | null | undefined)?._id;
    const userId = this.authService.getCurrentUser()?.id;
    this.isOwnApplication = !!userId && String(applicantId) === String(userId);

    const loadedAwardId =
      typeof app.awardId === 'object' && app.awardId !== null
        ? (app.awardId as any)._id
        : app.awardId;

    this.form.patchValue(
      {
        awardId: this.normalizeAwardId(loadedAwardId) ?? null,
        status: app.status,
      },
      { emitEvent: false },
    );

    const applicant = app.applicantId;
    if (applicant && typeof applicant === 'object') {
      this.personalDataGroup.patchValue(
        {
          fullName: applicant.fullName || '',
          email: applicant.email || '',
          scientificDegree: applicant.scientificDegree || '',
          phoneNumber: applicant.phoneNumber || '',
          university: applicant.university?.title || '',
          college: applicant.college?.title || '',
          department: applicant.department?.title || '',
        },
        { emitEvent: false },
      );
    }

    // internationalPublishing لم يعد جزءًا من استمارة هذه الجائزة — لا يُحمَّل في الفورم.

    this.councilEntries.clear();
    const councilEntries = Array.isArray(app.councilApprovedResearch)
      ? app.councilApprovedResearch
      : [];
    councilEntries.forEach((entry) => {
      this.councilEntries.push(this.buildCouncilEntryGroupFromModel(entry));
    });
    if (this.councilEntries.length === 0) this.councilEntries.push(this.createCouncilEntryGroup());
    // كل بطاقات الأبحاث مفتوحة افتراضيًا عند التحميل
    this.openCouncilEntries = new Set<number>(this.councilEntries.controls.map((_, i) => i));

    this.entries.clear();
    const researchEntries = Array.isArray(app.internationalResearchEvaluation)
      ? app.internationalResearchEvaluation
      : [];
    researchEntries.forEach((entry) => {
      this.entries.push(this.buildEntryGroupFromModel(entry));
    });
    if (this.entries.length === 0) this.entries.push(this.createEntryGroup());
    // كل بطاقات الأبحاث مفتوحة افتراضيًا عند التحميل
    this.openEntries = new Set<number>(this.entries.controls.map((_, i) => i));

    this.patchQuietly(() => this.patchScientificActivity(app.scientificActivity || {}));
    this.restoreSavedProofs(app);
    this.cdr.markForCheck();
  }

  /** استعادة إثباتات البنود المحفوظة عند فتح مسودة/طلب للتعديل. */
  private restoreSavedProofs(app: HumanEncouragingApplication): void {
    this.proofFiles.clear();
    this.savedProofs.clear();
    this.proofErrors = {};

    const add = (key: string, proof: SavedProof): void => {
      if (!key || !proof.name) return;
      const list = this.savedProofs.get(key) ?? [];
      if (!list.some((p) => p.name === proof.name)) this.savedProofs.set(key, [...list, proof]);
    };
    const proofOf = (a: any): SavedProof => {
      const url = String(a?.url || a?.path || a?.pdf || a?.fileUrl || '');
      return {
        name: String(
          a?.originalName || a?.originalname || a?.name || a?.filename || a?.title || a?.category ||
            (url ? this.fileNameFromUrl(url) : 'إثبات'),
        ),
        url,
        id: String(a?._id || a?.id || ''),
      };
    };

    // ١) مرفقات متداخلة داخل scientificActivity إن كانت مرفقة من الباك إند
    const visit = (node: any, path: string[]): void => {
      if (!node || typeof node !== 'object') return;
      if (Array.isArray(node)) {
        node.forEach((item, i) => visit(item, [...path, String(i)]));
        return;
      }
      const nested = (node as any).attachments ?? (node as any).attachment ?? (node as any).proofs;
      this.attachmentProofs(nested).forEach((proof) => add(path.join('.'), proof));
      Object.entries(node).forEach(([k, v]) => {
        if (k === 'attachments' || k === 'attachment' || k === 'proofs') return;
        visit(v, [...path, k]);
      });
    };
    visit((app as any).scientificActivity, []);

    // ٢) مستند الترجمة المخزَّن داخل صف الترجمة نفسه — الباك قد يخزّنه تحت
    //    pdf/proof/file بدل attachments، والزيارة أعلاه تلتقط attachments فقط.
    //    بدون هذه الخطوة تُطلب الملفات من جديد عند تعديل طلب محفوظ.
    const storedTranslations =
      (app as any).scientificActivity?.academicActivities?.bookTranslations ??
      (app as any).scientificActivity?.bookTranslations ??
      [];
    if (Array.isArray(storedTranslations)) {
      storedTranslations.forEach((row: any, i: number) => {
        const key = `academicActivities.bookTranslations.${i}`;
        ['pdf', 'proof', 'file', 'attachment', 'attachments'].forEach((field) => {
          const value = row?.[field];
          if (value === undefined || value === null || value === '') return;
          this.attachmentProofs(value).forEach((p) => add(key, p));
        });
      });
    }

    // ٣) المرفقات العامة أعلى الطلب (kind: item)
    const list = Array.isArray((app as any).attachments) ? (app as any).attachments : [];
    const queues = new Map<string, any[]>();
    list.forEach((att: any) => {
      if (!att || typeof att !== 'object' || att.kind !== 'item') return;
      const direct = this.proofKeyFromAttachment(att);
      if (direct) {
        add(direct, proofOf(att));
        return;
      }
      // تطبيع اسم البند: قد يُخزَّن ببادئة المسار (academicActivities.bookTranslations)
      const leaf = String(att.itemType || att.category || '')
        .trim()
        .replace(/^scientificActivity\./, '')
        .replace(/^academicActivities\./, '');
      if (!leaf) return;
      const q = queues.get(leaf) ?? [];
      q.push(att);
      queues.set(leaf, q);
    });

    // خريطة معرّف الصف المحفوظ (_id) → مفتاح الإثبات: الباك يخزّن مرفقات العناصر
    // بمعرّف العنصر (itemId)، فالمطابقة بالمعرّف أدق من الترتيب — صف بإثباتين
    // (PDF + صورة) أو صفوف أعيد ترتيبها كانت تُوزَّع خطأً بالفهرس فتضيع الملفات.
    const rowKeyById = new Map<string, string>();
    const indexRows = (rows: unknown[], prefix: string): void => {
      rows.forEach((row: any, i: number) => {
        const id = String(row?.getRawValue?.()?._id ?? row?._id ?? '');
        if (id) rowKeyById.set(id, `${prefix}.${i}`);
      });
    };
    const distribute = (files: any[], leaf: string): Set<string> => {
      const mapped = new Set<string>();
      files.forEach((f) => {
        const key = rowKeyById.get(String(f?.itemId || ''));
        if (key) {
          mapped.add(key);
          add(key, proofOf(f));
        }
      });
      return mapped;
    };
    const distributeByIndex = (
      files: any[],
      claimed: Set<string>,
      prefix: string,
      length: number,
    ): void => {
      let cursor = 0;
      files.forEach((f) => {
        while (cursor < length && claimed.has(`${prefix}.${cursor}`)) cursor++;
        if (cursor < length) {
          add(`${prefix}.${cursor}`, proofOf(f));
          claimed.add(`${prefix}.${cursor}`);
          cursor++;
        }
      });
    };

    queues.forEach((files, leaf) => {
      const rows = this.awardRows.filter(
        (r) => r.rel.split('.').pop() === leaf && this.getSA(`${r.rel}.active`) === true,
      );
      rows.forEach((r, i) => files[i] && add(r.rel, proofOf(files[i])));

      // مؤلفات / ترجمات / أنشطة مجتمعية: بالمعرّف أولًا، والترتيب احتياطًا للمرفقات بلا معرّف
      if (/^(publishedWorks|communityActivities)$/.test(leaf)) {
        const arr = this.scientificActivityGroup.get(leaf) as FormArray | null;
        if (arr) indexRows(arr.controls, leaf);
        const claimed = distribute(files, leaf);
        distributeByIndex(
          files.filter((f) => !rowKeyById.get(String(f?.itemId || ''))),
          claimed,
          leaf,
          arr ? arr.length : 0,
        );
      }
      if (leaf === 'bookTranslations') {
        indexRows(this.bookTranslations.controls, 'academicActivities.bookTranslations');
        const claimed = distribute(files, leaf);
        distributeByIndex(
          files.filter((f) => !rowKeyById.get(String(f?.itemId || ''))),
          claimed,
          'academicActivities.bookTranslations',
          this.bookTranslations.length,
        );
      }
    });
  }

  /** مرفقات الإثبات من أي صيغة (نص / مصفوفة / كائنات). */
  private attachmentProofs(value: any): SavedProof[] {
    if (!value) return [];
    const out: SavedProof[] = [];
    const push = (v: any): void => {
      if (typeof v === 'string' && v.trim()) {
        out.push({ name: this.fileNameFromUrl(v), url: v });
      } else if (v && typeof v === 'object') {
        const url = String(v.url || v.path || v.pdf || v.fileUrl || '');
        const name = String(
          v.originalName || v.originalname || v.name || v.filename || v.title || v.category ||
            (url ? this.fileNameFromUrl(url) : 'إثبات'),
        );
        if (name) out.push({ name, url, id: String(v._id || v.id || '') });
      }
    };
    if (Array.isArray(value)) value.forEach(push);
    else if (typeof value === 'object') Object.values(value).forEach(push);
    else push(value);
    return out;
  }

  private fileNameFromUrl(url: string): string {
    const raw = url.split('?')[0].split('/').pop() || '';
    try {
      return decodeURIComponent(raw) || 'إثبات';
    } catch {
      return raw || 'إثبات';
    }
  }

  /** استخراج مسار البند من المرفق إن كان مخزّناً كمسار كامل. */
  private proofKeyFromAttachment(att: any): string {
    const candidates = [att?.itemId, att?.itemType, att?.fieldName, att?.field, att?.path];
    for (const candidate of candidates) {
      const raw = String(candidate || '').trim();
      if (!raw) continue;
      if (raw.startsWith('scientificActivity[')) {
        const parts = Array.from(raw.matchAll(/\[([^\]]+)\]/g))
          .map((m) => m[1])
          .filter((p) => p !== 'proof');
        if (parts.length) return parts.join('.');
        continue;
      }
      const dot = raw.replace(/^scientificActivity\./, '').replace(/\.proof$/, '');
      if (
        this.awardRows.some((r) => r.rel === dot) ||
        /^(publishedWorks|communityActivities)\.\d+$/.test(dot) ||
        /^(academicActivities\.)?bookTranslations\.\d+$/.test(dot)
      ) {
        return dot;
      }
    }
    return '';
  }

  /** validators مشتركة لأبحاث المجلس والأبحاث الدولية (رجعت للدولية). */
  private entryValidators(field: string) {
    return this.formRules.validators('encouragingHuman', `internationalResearchEvaluation.*.${field}`);
  }

  private councilEntryValidators(field: string) {
    return this.formRules.validators('encouragingHuman', `councilApprovedResearch.*.${field}`);
  }

  isEntryRequired(field: string): boolean {
    const rule = this.formRules.field(
      'encouragingHuman',
      `internationalResearchEvaluation.*.${field}`,
    );
    return !!(rule?.required || rule?.requiredOnSubmit || rule?.minItemsOnSubmit);
  }

  isCouncilEntryRequired(field: string): boolean {
    const rule = this.formRules.field('encouragingHuman', `councilApprovedResearch.*.${field}`);
    return !!(rule?.required || rule?.requiredOnSubmit || rule?.minItemsOnSubmit);
  }

  /**
   * @param validatorsFor 'council' | 'international' | 'none'
   *   - council: نستخدم councilEntryValidators
   *   - international: نستخدم entryValidators
   *   - none: بدون validators
   */
  private buildEntryBaseControls(
    entry: any,
    options: {
      validatorsFor?: 'council' | 'international' | 'none';
    } = {},
  ): Record<string, AbstractControl> {
    const { validatorsFor = 'international' } = options;

    const v = (field: string) => {
      if (validatorsFor === 'none') return undefined;
      return validatorsFor === 'council'
        ? this.councilEntryValidators(field)
        : this.entryValidators(field);
    };

    return {
      _id: this.fb.control(entry._id || null),
      researchTitle: this.fb.control(entry.researchTitle || '', v('researchTitle')),
      researchUrl: this.fb.control(entry.researchUrl || '', v('researchUrl')),
      journalTitle: this.fb.control(entry.journalTitle || '', v('journalTitle')),
      journalUrl: this.fb.control(entry.journalUrl || '', v('journalUrl')),
      journal_ISSN: this.fb.control(entry.journal_ISSN || '', v('journal_ISSN')),
      impactFactor: this.fb.control(entry.impactFactor ?? null, v('impactFactor')),
      pageCountFrom: this.fb.control(entry.pageCountFrom || '', v('pageCountFrom')),
      pageCountTo: this.fb.control(entry.pageCountTo || '', v('pageCountTo')),
      DOIFactor: this.fb.control(entry.DOIFactor || '', v('DOIFactor')),
      publishDate: this.fb.control(toDateInputValue(entry.publishDate), v('publishDate')),
      isSpecialized: this.fb.control(entry.isSpecialized === true),
      isScopusIndexed: this.fb.control(entry.isScopusIndexed === true),
    };
  }

  /** أبحاث المجلس — عليها validators (council) */
  private buildCouncilEntryGroupFromModel(entry: any): FormGroup {
    return this.fb.group({
      ...this.buildEntryBaseControls(entry, {
        validatorsFor: 'council',
      }),
      councilRatingBand: this.fb.control(
        (entry.councilRatingBand || '7') as HumanCouncilRatingBand,
        Validators.required,
      ),
    });
  }

  /** الأبحاث الدولية — رجع لها الفاليديشن بالكامل (validatorsFor: international) */
  private buildEntryGroupFromModel(entry: any): FormGroup {
    const researcherRole: HumanResearcherRole =
      (entry.researcherRole as HumanResearcherRole) || 'وحيد';
    // الربع يظهر فقط عند تفعيل «مفهرسة في Scopus»
    const quartile: HumanQuartile | null =
      entry.isScopusIndexed === true
        ? (entry.quartile as HumanQuartile) || 'q1'
        : null;

    const group = this.fb.group({
      ...this.buildEntryBaseControls(entry, {
        validatorsFor: 'international',
      }),
      quartile: this.fb.control(
        quartile,
        // مطلوب فقط عندما تكون المجلة مفهرسة في Scopus
        (control: AbstractControl) =>
          control.parent?.get('isScopusIndexed')?.value === true && !control.value
            ? { required: true }
            : null,
      ),
      researcherRole: this.fb.control(researcherRole, Validators.required),
    });

    // عند إيقاف «مفهرسة في Scopus» يُمسح الربع ويُخفى الحقل
    const scopusCtrl = group.get('isScopusIndexed');
    const quartileCtrl = group.get('quartile');
    scopusCtrl?.valueChanges.subscribe((indexed) => {
      if (indexed !== true) {
        quartileCtrl?.setValue(null, { emitEvent: false });
      }
      quartileCtrl?.updateValueAndValidity({ emitEvent: false });
      this.cdr.markForCheck();
    });

    return group;
  }

  private createEntryGroup(): FormGroup {
    return this.buildEntryGroupFromModel(createBlankHumanInternationalEntry());
  }

  private createCouncilEntryGroup(): FormGroup {
    return this.buildCouncilEntryGroupFromModel(createBlankHumanCouncilEntry());
  }

  addEntry(): void {
    if (this.MAX_ENTRIES != null && this.entries.length >= this.MAX_ENTRIES) return;
    this.entries.push(this.createEntryGroup());
    this.openEntries.add(this.entries.length - 1);
    this.errorMessage = '';
    this.cdr.markForCheck();
  }

  addCouncilEntry(): void {
    if (this.MAX_ENTRIES != null && this.councilEntries.length >= this.MAX_ENTRIES) return;
    this.councilEntries.push(this.createCouncilEntryGroup());
    this.openCouncilEntries.add(this.councilEntries.length - 1);
    this.errorMessage = '';
    this.cdr.markForCheck();
  }

  async removeEntry(index: number): Promise<void> {
    if (this.entries.length <= this.MIN_ENTRIES) return;
    const confirmed = await this.confirmationService.confirm('هل أنت متأكد من حذف هذا البحث؟', {
      title: 'حذف البحث',
      confirmText: 'نعم، احذف',
      cancelText: 'إلغاء',
      tone: 'danger',
    });
    if (!confirmed) return;

    this.entries.removeAt(index);
    const newOpen = new Set<number>();
    this.openEntries.forEach((idx) => {
      if (idx === index) return;
      newOpen.add(idx > index ? idx - 1 : idx);
    });
    this.openEntries = newOpen;
    this.errorMessage = '';
    this.cdr.markForCheck();
  }

  async removeCouncilEntry(index: number): Promise<void> {
    if (this.councilEntries.length <= this.MIN_ENTRIES) return;
    const confirmed = await this.confirmationService.confirm('هل أنت متأكد من حذف هذا البحث؟', {
      title: 'حذف البحث',
      confirmText: 'نعم، احذف',
      cancelText: 'إلغاء',
      tone: 'danger',
    });
    if (!confirmed) return;

    this.councilEntries.removeAt(index);
    const newOpen = new Set<number>();
    this.openCouncilEntries.forEach((idx) => {
      if (idx === index) return;
      newOpen.add(idx > index ? idx - 1 : idx);
    });
    this.openCouncilEntries = newOpen;
    this.errorMessage = '';
    this.cdr.markForCheck();
  }

  private patchScientificActivity(sa: any): void {
    if (!sa || typeof sa !== 'object') return;

    const setGroup = (path: string[], value: any): void => {
      let ctrl: AbstractControl | null = this.scientificActivityGroup;
      for (const p of path) {
        ctrl = ctrl ? ctrl.get(p) : null;
      }
      if (ctrl) ctrl.patchValue(value, { emitEvent: false });
    };

    const agp = sa.awardsGrantsPatents || {};
    setGroup(['awardsGrantsPatents', 'isGlobal', 'active'], !!agp.isGlobal?.active);
    setGroup(['awardsGrantsPatents', 'isGlobal', 'award', 'active'], !!agp.isGlobal?.award?.active);
    setGroup(['awardsGrantsPatents', 'isGlobal', 'award', 'count'], agp.isGlobal?.award?.count ?? 0);
    setGroup(['awardsGrantsPatents', 'isGlobal', 'grants', 'active'], !!agp.isGlobal?.grants?.active);
    setGroup(['awardsGrantsPatents', 'isGlobal', 'grants', 'count'], agp.isGlobal?.grants?.count ?? 0);
    setGroup(['awardsGrantsPatents', 'isGlobal', 'patents', 'active'], !!agp.isGlobal?.patents?.active);
    setGroup(['awardsGrantsPatents', 'isGlobal', 'patents', 'count'], agp.isGlobal?.patents?.count ?? 0);

    setGroup(['awardsGrantsPatents', 'isRegional', 'active'], !!agp.isRegional?.active);
    setGroup(
      ['awardsGrantsPatents', 'isRegional', 'award', 'active'],
      !!agp.isRegional?.award?.active,
    );
    setGroup(
      ['awardsGrantsPatents', 'isRegional', 'award', 'count'],
      agp.isRegional?.award?.count ?? 0,
    );
    setGroup(
      ['awardsGrantsPatents', 'isRegional', 'grants', 'active'],
      !!agp.isRegional?.grants?.active,
    );
    setGroup(
      ['awardsGrantsPatents', 'isRegional', 'grants', 'count'],
      agp.isRegional?.grants?.count ?? 0,
    );

    setGroup(['awardsGrantsPatents', 'isLocal', 'active'], !!agp.isLocal?.active);
    setGroup(['awardsGrantsPatents', 'isLocal', 'award', 'active'], !!agp.isLocal?.award?.active);
    setGroup(['awardsGrantsPatents', 'isLocal', 'award', 'count'], agp.isLocal?.award?.count ?? 0);

    const sbm = sa.scientificBodyMembership || {};
    setGroup(
      ['scientificBodyMembership', 'isInternational', 'active'],
      !!sbm.isInternational?.active,
    );
    setGroup(['scientificBodyMembership', 'isInternational', 'count'], sbm.isInternational?.count ?? 0);
    setGroup(['scientificBodyMembership', 'isSpecial', 'active'], !!sbm.isSpecial?.active);
    setGroup(['scientificBodyMembership', 'isSpecial', 'count'], sbm.isSpecial?.count ?? 0);
    setGroup(['scientificBodyMembership', 'isLocal', 'active'], !!sbm.isLocal?.active);
    setGroup(['scientificBodyMembership', 'isLocal', 'count'], sbm.isLocal?.count ?? 0);

    const cp = sa.conferenceParticipation || {};
    setGroup(
      ['conferenceParticipation', 'isInternationalConference', 'active'],
      !!cp.isInternationalConference?.active,
    );
    setGroup(
      ['conferenceParticipation', 'isInternationalConference', 'count'],
      cp.isInternationalConference?.count ?? 0,
    );
    setGroup(['conferenceParticipation', 'isLocalConference', 'active'], !!cp.isLocalConference?.active);
    setGroup(
      ['conferenceParticipation', 'isLocalConference', 'count'],
      cp.isLocalConference?.count ?? 0,
    );
    setGroup(
      ['conferenceParticipation', 'isParticipatingConference', 'active'],
      !!cp.isParticipatingConference?.active,
    );
    setGroup(
      ['conferenceParticipation', 'isParticipatingConference', 'count'],
      cp.isParticipatingConference?.count ?? 0,
    );
    setGroup(
      ['conferenceParticipation', 'isInternationalArtsExhibition', 'active'],
      !!cp.isInternationalArtsExhibition?.active,
    );
    setGroup(
      ['conferenceParticipation', 'isInternationalArtsExhibition', 'count'],
      cp.isInternationalArtsExhibition?.count ?? 0,
    );
    setGroup(
      ['conferenceParticipation', 'isLocalArtsExhibition', 'active'],
      !!cp.isLocalArtsExhibition?.active,
    );
    setGroup(
      ['conferenceParticipation', 'isLocalArtsExhibition', 'count'],
      cp.isLocalArtsExhibition?.count ?? 0,
    );

    const ts = sa.thesisSupervision || {};
    setGroup(['thesisSupervision', 'isSupervised', 'active'], !!ts.isSupervised?.active);
    setGroup(['thesisSupervision', 'isSupervised', 'count'], ts.isSupervised?.count ?? 0);

    const ra = sa.reviewActivities || {};
    const reviewKeys = [
      'isInternational',
      'isLocal',
      'isThesis',
      'isBook',
      'isPromotionCommittee',
    ];
    reviewKeys.forEach((key) => {
      setGroup(['reviewActivities', key, 'active'], !!ra[key]?.active);
      setGroup(['reviewActivities', key, 'count'], ra[key]?.count ?? 0);
    });

    const fr = sa.fundedResearch || {};
    setGroup(['fundedResearch', 'isMain', 'active'], !!fr.isMain?.active);
    setGroup(['fundedResearch', 'isMain', 'count'], fr.isMain?.count ?? 0);
    setGroup(['fundedResearch', 'isParticipant', 'active'], !!fr.isParticipant?.active);
    setGroup(['fundedResearch', 'isParticipant', 'count'], fr.isParticipant?.count ?? 0);
    setGroup(['fundedResearch', 'isCenterOrLab', 'active'], !!fr.isCenterOrLab?.active);
    setGroup(['fundedResearch', 'isCenterOrLab', 'count'], fr.isCenterOrLab?.count ?? 0);
    setGroup(['fundedResearch', 'isUni', 'active'], !!fr.isUni?.active);
    setGroup(['fundedResearch', 'isUni', 'count'], fr.isUni?.count ?? 0);

    this.publishedWorks.clear();
    if (Array.isArray(sa.publishedWorks)) {
      sa.publishedWorks.forEach((w: any) => this.publishedWorks.push(this.createPublishedWorkGroup(w)));
    }

    this.bookTranslations.clear();
    const storedTranslations = sa.academicActivities?.bookTranslations ?? sa.bookTranslations ?? [];
    if (Array.isArray(storedTranslations)) {
      storedTranslations.forEach((t: any) =>
        this.bookTranslations.push(this.createTranslationWorkGroup(t)),
      );
    }

    this.communityActivities.clear();
    this.communityExtraTitles.clear();
    if (Array.isArray(sa.communityActivities)) {
      sa.communityActivities.forEach((act: any) => {
        this.communityActivities.push(this.createCommunityActivityGroup(act));
      });
      // عناوين إضافية محفوظة (أكثر من عنوان للنشاط) — تُحفظ حتى تُرسَل كما هي عند الحفظ.
      sa.communityActivities.forEach((act: any, idx: number) => {
        if (Array.isArray(act?.title) && act.title.length > 1) {
          const extras = act.title
            .slice(1)
            .map((t: any) => String(t ?? '').trim())
            .filter(Boolean);
          if (extras.length) this.communityExtraTitles.set(idx, extras);
        }
      });
    }

    this.communityActivities.controls.forEach((ctrl) => {
      ctrl.get('title')?.enable({ emitEvent: false });
      ctrl.get('administrativePosition')?.enable({ emitEvent: false });
    });

    this.syncActivityDisabledStates();
  }

  private syncActivityDisabledStates(): void {
    const visit = (control: AbstractControl): void => {
      if (control instanceof FormGroup) {
        this.applyActivityCountState(control);
        Object.values(control.controls).forEach(visit);
      } else if (control instanceof FormArray) {
        control.controls.forEach(visit);
      }
    };
    visit(this.scientificActivityGroup);
  }

  private applyActivityCountState(group: FormGroup): void {
    const active = group.get('active');
    const count = group.get('count');
    if (!active || !count) return;
    if (active.value === true) {
      if (count.disabled) count.enable({ emitEvent: false });
    } else if (!count.disabled) {
      count.disable({ emitEvent: false });
    }
  }

  private wireActivityToggles(): void {
    const visit = (control: AbstractControl, rel: string): void => {
      if (control instanceof FormGroup) {
        const active = control.get('active');
        const count = control.get('count');
        if (active && count) {
          this.applyActivityCountState(control);
          active.valueChanges.pipe(takeUntil(this.destroy$)).subscribe((isOn) => {
            this.applyActivityCountState(control);
            if (isOn === true) {
              if (!(Number(count.value) >= 1)) count.setValue(1, { emitEvent: false });
            } else {
              // إيقاف البند يُخفي العدّاد والرفع ويعيدهما للحالة الابتدائية.
              if (Number(count.value) !== 0) count.setValue(0, { emitEvent: false });
              if (rel) {
                this.proofFiles.delete(rel);
                delete this.proofErrors[rel];
              }
            }
            this.cdr.markForCheck();
          });
        }
        Object.entries(control.controls).forEach(([key, child]) =>
          visit(child, rel ? `${rel}.${key}` : key),
        );
      } else if (control instanceof FormArray) {
        control.controls.forEach((child, i) => visit(child, rel ? `${rel}.${i}` : String(i)));
      }
    };
    visit(this.scientificActivityGroup, '');
  }

  get activityValidationErrors(): FormFieldError[] {
    const errors: FormFieldError[] = [];

    const visit = (control: AbstractControl, path: string[]): void => {
      if (control instanceof FormGroup) {
        const active = control.get('active');
        const count = control.get('count');

        if (active?.value === true && count) {
          const apiPath = ['scientificActivity', ...path].join('.');
          const countPath = `${apiPath}.count`;
          const countValue = Number(count.value);

          // الباك: min: 0 — الصفر قيمة مقبولة.
          if (!Number.isInteger(countValue) || countValue < 0) {
            errors.push({
              key: countPath,
              path: countPath,
              label: this.formRules.label('encouragingHuman', countPath) || 'عدد النشاط',
              message:
                this.formRules.errorMessage('encouragingHuman', countPath, 'required') ||
                'يُرجى إدخال العدد كرقم صحيح لا يقل عن صفر.',
              hint: this.formRules.hint('encouragingHuman', countPath),
            });
          }
        }

        for (const [key, child] of Object.entries(control.controls)) {
          if (key === 'active' || key === 'count') continue;
          visit(child, [...path, key]);
        }
        return;
      }

      if (control instanceof FormArray) {
        control.controls.forEach((child, index) => visit(child, [...path, String(index)]));
      }
    };

    visit(this.scientificActivityGroup, []);

    this.communityActivities.controls.forEach((ctrl, idx) => {
      // تشجيعية — العلوم الإنسانية: بلا حقل العدّ (فقواعد الباك)

      // مطابق للباك (validateAdministrativePositions): النشاط الإداري
      // يجب أن يُختار له منصب إداري من القائمة.
      const titles = this.communityActivityTitlesFor(idx, ctrl.getRawValue());
      const adminPath = `scientificActivity.communityActivities.${idx}.administrativePosition`;
      if (
        this.needsAdministrativePositionFor(titles) &&
        !String(ctrl.get('administrativePosition')?.value || '').trim()
      ) {
        errors.push({
          key: adminPath,
          path: adminPath,
          label: 'المنصب الإداري',
          message: 'يُرجى اختيار المنصب الإداري لهذا النشاط.',
          hint: '',
        });
      }
    });

    this.publishedWorks.controls.forEach((ctrl, idx) => {
      const base = `scientificActivity.publishedWorks.${idx}`;
      const scope = String(ctrl.get('scope')?.value || '').trim();
      if (!scope) {
        errors.push({
          key: `${base}.scope`,
          path: `${base}.scope`,
          label: 'نوع النشر',
          message: 'يُرجى اختيار نوع النشر.',
          hint: '',
        });
      }
    });

    this.bookTranslations.controls.forEach((ctrl, idx) => {
      const base = `scientificActivity.academicActivities.bookTranslations.${idx}`;
      const title = String(ctrl.get('title')?.value || '').trim();
      if (!title) {
        errors.push({
          key: `${base}.title`,
          path: `${base}.title`,
          label: 'عنوان الكتاب المترجم',
          message: 'يُرجى إدخال عنوان الكتاب المترجم عند تقديم الطلب.',
          hint: '',
        });
      }
      if (!this.rowHasProof(`academicActivities.bookTranslations.${idx}`)) {
        errors.push({
          key: `${base}.pdf`,
          path: `${base}.pdf`,
          label: 'مستند إثبات الترجمة',
          message: 'يُرجى إرفاق مستند إثبات الترجمة عند تقديم الطلب.',
          hint: '',
        });
      }
    });

    return errors;
  }

  get scientificActivityErrors(): FormFieldError[] {
    return this.activityValidationErrors.filter(
      (e) => !e.path.startsWith('scientificActivity.communityActivities'),
    );
  }

  get administrativeActivityErrors(): FormFieldError[] {
    return this.activityValidationErrors.filter((e) =>
      e.path.startsWith('scientificActivity.communityActivities'),
    );
  }

  activityError(path: string): string {
    if (this.previewMode) return '';
    if (!this.submitAttempted && !this.attemptedGroups.has(this.groupForPath(path))) {
      const ctrl = this.form.get(path);
      if (!ctrl || !(ctrl.touched || ctrl.dirty)) return '';
    }
    return this.activityValidationErrors.find((error) => error.path === path)?.message || '';
  }

  // ── صفحة الجوائز والإنجازات: حسابات العرض ─────────────────────────
  rowsOfCat(cat: string): { rel: string; label: string }[] {
    return this.awardRows.filter((r) => r.cat === cat);
  }

  allCatKeys(): string[] {
    return ['awardsGrantsPatents', ...this.humanGroups.map((g) => g.key)];
  }

  catTitle(key: string): string {
    if (key === 'awardsGrantsPatents') return 'الجوائز والمنح وبراءات الاختراع';
    return this.humanGroups.find((g) => g.key === key)?.title || '';
  }

  catIcon(key: string): string {
    if (key === 'awardsGrantsPatents') return 'fa-solid fa-trophy';
    return this.humanGroups.find((g) => g.key === key)?.icon || 'fa-solid fa-star';
  }

  private static readonly CAT_TONES = ['tone-blue', 'tone-purple', 'tone-teal', 'tone-green', 'tone-amber'];

  catTone(key: string): string {
    const keys = this.allCatKeys();
    const idx = Math.max(0, keys.indexOf(key));
    return HumanEncouragingApplicationFormComponent.CAT_TONES[idx % HumanEncouragingApplicationFormComponent.CAT_TONES.length];
  }

  /** المسار النسبي لبند جائزة داخل نطاق (دولي/إقليمي/محلي). */
  scopeRowRel(scope: { key: string }, item: { key: string }): string {
    return `awardsGrantsPatents.${scope.key}.${item.key}`;
  }

  /** حالة البند: معطّل / ناقص إثبات / مكتمل. */
  rowState(rel: string): 'off' | 'missing' | 'completed' {
    if (this.getSA(`${rel}.active`) !== true) return 'off';
    return this.rowHasProof(rel) ? 'completed' : 'missing';
  }

  /** هل للبند أي إثبات (جديد أو محفوظ)؟ — القطاع الإنساني يدعم أكثر من ملف. */
  rowHasProof(key: string): boolean {
    return this.proofFilesOf(key).length > 0 || this.savedProofsOf(key).length > 0;
  }

  rowMatches(rel: string, label: string, catTitle: string): boolean {
    const q = this.awardSearch.trim();
    if (q && !label.includes(q) && !catTitle.includes(q)) return false;
    const state = this.rowState(rel);
    if (this.awardFilter === 'missing') return state === 'missing';
    if (this.awardFilter === 'active') return state !== 'off';
    return true;
  }

  /** هل فيه بند مطابق للبحث/الفلترة داخل نطاق الجائزة ده؟ */
  scopeHasMatch(scope: { key: string; items: { key: string; label: string }[] }): boolean {
    const title = this.catTitle('awardsGrantsPatents');
    return scope.items.some((item) =>
      this.rowMatches(this.scopeRowRel(scope, item), item.label, title),
    );
  }

  catMatches(key: string): boolean {
    const title = this.catTitle(key);
    return this.rowsOfCat(key).some((r) => this.rowMatches(r.rel, r.label, title));
  }

  anyCatMatches(): boolean {
    return this.allCatKeys().some((key) => this.catMatches(key));
  }

  get awardSearchActive(): boolean {
    return this.awardSearch.trim().length > 0 || this.awardFilter !== 'all';
  }

  onAwardSearch(event: Event): void {
    this.awardSearch = (event.target as HTMLInputElement).value;
    this.cdr.markForCheck();
  }

  setAwardFilter(filter: 'all' | 'missing' | 'active'): void {
    this.awardFilter = filter;
    this.cdr.markForCheck();
  }

  /** عدد البنود المطابقة لفلتر معيّن (لعدّاد الـpills). */
  filterCount(filter: 'all' | 'missing' | 'active'): number {
    if (filter === 'all') return this.awardStats().total;
    let count = 0;
    for (const row of this.awardRows) {
      const state = this.rowState(row.rel);
      if (filter === 'missing' && state === 'missing') count++;
      if (filter === 'active' && state !== 'off') count++;
    }
    return count;
  }

  catActiveCount(key: string): number {
    return this.rowsOfCat(key).filter((r) => this.rowState(r.rel) !== 'off').length;
  }

  catMissingCount(key: string): number {
    return this.rowsOfCat(key).filter((r) => this.rowState(r.rel) === 'missing').length;
  }

  catRowsTotal(key: string): number {
    return this.rowsOfCat(key).length;
  }

  /** القسمان اللذان يعرضان درجة حيّة (ب1، ب2 فقط). */
  isScoredCategory(cat: string): boolean {
    return HumanEncouragingApplicationFormComponent.SCORED_CATS.includes(cat);
  }

  /** درجة البند = الوزن × العدد (للعرض فقط، بدون سقف). */
  itemScore(rel: string): number {
    if (this.getSA(`${rel}.active`) !== true) return 0;
    const weight = HumanEncouragingApplicationFormComponent.SCORE_WEIGHTS[rel] ?? 0;
    return weight * this.countOf(rel);
  }

  itemScoreLabel(rel: string): string {
    return String(this.itemScore(rel));
  }

  sectionRawScore(cat: string): number {
    return this.rowsOfCat(cat).reduce((sum, r) => sum + this.itemScore(r.rel), 0);
  }

  sectionCapped(cat: string): boolean {
    return this.sectionRawScore(cat) > HumanEncouragingApplicationFormComponent.SCORE_CAP;
  }

  sectionScoreLabel(cat: string): string {
    const cap = HumanEncouragingApplicationFormComponent.SCORE_CAP;
    return this.sectionCapped(cat)
      ? `${cap} / ${cap} (الحد الأقصى)`
      : `${String(this.sectionRawScore(cat))} / ${cap}`;
  }

  /**
   * إثبات المؤلفات العلمية — مانع تقديم فقط ولا يمنع حفظ المسودة.
   * الباك (validateRequiredActivityFiles) يشترط ملف إثبات (pdf أو image)
   * لكل عنصر في publishedWorks؛ بنود ب1/ب2 (الجوائز والعضويات) لا يشترط لها إثباتًا.
   */
  private publishedWorksProofErrors(): FormFieldError[] {
    const errors: FormFieldError[] = [];
    for (let i = 0; i < this.publishedWorks.length; i++) {
      if (this.rowHasProof(`publishedWorks.${i}`)) continue;
      const path = `scientificActivity.publishedWorks.${i}.proof`;
      errors.push({
        key: path,
        path,
        label: `مؤلف علمي رقم ${i + 1}`,
        message: 'يُرجى إرفاق مستند الإثبات لهذا المؤلف العلمي.',
        hint: '',
      });
    }
    return errors;
  }

  /**
   * رسالة الإثبات تحت بنود ب1/ب2 — تلميح غير مانع (الباك لا يشترط إثباتًا لها)،
   * تظهر بعد محاولة التقديم فقط.
   */
  rowProofError(rel: string): string {
    if (!this.submitAttempted && !this.attemptedGroups.has('scientific')) return '';
    if (!this.isScoredCategory(rel.split('.')[0])) return '';
    if (this.getSA(`${rel}.active`) !== true || this.rowHasProof(rel)) return '';
    return 'يُرجى إرفاق مستند الإثبات لهذا البند.';
  }

  missingHint(rel: string): string {
    return this.rowState(rel) === 'missing' ? 'يُرجى إرفاق مستند الإثبات لهذا البند.' : 'اكتملت البيانات';
  }

  catStatusLabel(key: string): string {
    if (this.catActiveCount(key) === 0) return 'لا شيء مفعّل';
    const missing = this.catMissingCount(key);
    return missing > 0 ? `${missing} ناقص` : 'مكتملة';
  }

  catStatusClass(key: string): string {
    if (this.catActiveCount(key) === 0) return 'is-gray';
    return this.catMissingCount(key) > 0 ? 'is-amber' : 'is-green';
  }

  catHasActive(key: string): boolean {
    return this.catActiveCount(key) > 0;
  }

  /** الكاتيجوري: مفتوحة افتراضيًا دائمًا (والطي/الفتح عبر catOverrides، ودايمًا مفتوحة أثناء البحث/الفلترة). */
  isCatExpanded(key: string): boolean {
    if (this.awardSearchActive) return true;
    if (this.catOverrides.has(key)) return this.catOverrides.get(key) === true;
    return true;
  }

  toggleCat(key: string): void {
    this.catOverrides.set(key, !this.isCatExpanded(key));
    this.cdr.markForCheck();
  }

  /** إحصائيات الصفحة: بنود الجوائز + المؤلفات والترجمات. */
  awardStats(): { active: number; completed: number; missing: number; total: number } {
    let active = 0;
    let completed = 0;
    let total = 0;

    for (const row of this.awardRows) {
      total++;
      const state = this.rowState(row.rel);
      if (state !== 'off') active++;
      if (state === 'completed') completed++;
    }

    for (let i = 0; i < this.publishedWorks.length; i++) {
      total++;
      active++;
      if (this.rowHasProof(`publishedWorks.${i}`)) completed++;
    }

    for (let i = 0; i < this.bookTranslations.length; i++) {
      total++;
      active++;
      if (this.rowHasProof(`academicActivities.bookTranslations.${i}`)) completed++;
    }

    return { active, completed, missing: active - completed, total };
  }

  ringPercent(): number {
    const stats = this.awardStats();
    if (stats.active === 0) return 0;
    return Math.round((stats.completed / stats.active) * 100);
  }

  /** إزاحة حلقة التقدّم (محيط دائرة نصف قطرها 30). */
  ringOffset(): number {
    const circumference = 2 * Math.PI * 30;
    const stats = this.awardStats();
    const pct = stats.active === 0 ? 0 : stats.completed / stats.active;
    return circumference * (1 - pct);
  }

  /** زيادة/تقليل العدد بخطوة واحدة (الحد الأدنى 0 — مطابق للباك). */
  stepCount(rel: string, delta: number): void {
    const ctrl = this.scientificActivityGroup.get(`${rel}.count`);
    if (!ctrl || ctrl.disabled) return;
    const current = Number(ctrl.value) || 0;
    const next = Math.max(0, current + delta);
    if (next === current) return;
    ctrl.setValue(next);
    ctrl.markAsTouched();
    this.cdr.markForCheck();
  }

  /** قيمة العدد كرقم (لحالة الـdisabled بتاعة أزرار الـstepper في القالب). */
  countOf(rel: string): number {
    return Number(this.getSA(`${rel}.count`)) || 0;
  }

  /** بادج نوع المرفق: PDF أو IMG. */
  proofBadge(file: File | string): 'PDF' | 'IMG' {
    if (file instanceof File) {
      return file.type.startsWith('image/') || /\.(jpe?g|png)$/i.test(file.name) ? 'IMG' : 'PDF';
    }
    return /\.(jpe?g|png)$/i.test(String(file)) ? 'IMG' : 'PDF';
  }

  proofError(key: string): string {
    return this.proofErrors[key] || '';
  }

  /** معاينة ملف إثبات جديد (Blob) في نافذة المعاينة المشتركة. */
  viewProof(file: File): void {
    this.previewService.open(file, file.name || 'ملف الإثبات');
  }

  private showToast(text: string): void {
    this.toast = { text };
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.toast = null;
      this.cdr.markForCheck();
    }, 2200);
  }

  /** تتبّع «تغييرات غير محفوظة» — يتجاهل الـpatches البرمجية وقت التحميل. */
  private wireDirtyTracking(): void {
    this.form.valueChanges
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => {
        if (this.suppressDirty) return;
        this.isDirty = true;
        this.cdr.markForCheck();
      });
  }

  private patchQuietly(patch: () => void): void {
    this.suppressDirty = true;
    try {
      patch();
    } finally {
      this.suppressDirty = false;
    }
  }

  scrollToTop(): void {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  getStatusLabel(status: HumanEncouragingStatus): string {
    return HUMAN_STATUS_LABELS[status];
  }

  onFormFocusout(): void {
    if (!this.previewMode) this.cdr.markForCheck();
  }

  dismissError(): void {
    this.errorMessage = '';
    this.backendErrors = {};
    this.backendHints = {};
    this.completionErrors = [];
    this.completionFields = {};
    this.summaryErrors = [];
  }

  backendError(path: string): string {
    if (this.previewMode || !this.isErrorVisible(path)) return '';

    const message = this.backendErrors[path];
    if (message) {
      const hint = this.backendHints[path];
      return hint && hint !== message ? `${message} - ${hint}` : message;
    }

    return this.ruleErrorFor(path)?.message || '';
  }

  neutralHint(path: string): string {
    if (!this.previewMode) return '';
    return this.backendHints[path] || '';
  }

  focusError(path: string): void {
    if (!path) return;
    this.focusFirstError({ [path]: '' });
  }

  private focusFirstError(fields: Record<string, string>): void {
    const paths = Object.keys(fields);
    if (!paths.length) return;

    const stepOf = (p: string) => this.stepForPath(p) ?? 1;
    const firstStep = Math.min(...paths.map(stepOf));
    const stepPaths = paths.filter((p) => stepOf(p) === firstStep);

    this.currentStep = firstStep;
    stepPaths.forEach((p) => this.expandAwardCategoryForPath(p));

    if (firstStep === 2) {
      this.publishingSubStep = stepPaths.some((p) => p.startsWith('councilApprovedResearch')) ? 1 : 2;
      stepPaths.forEach((p) => {
        const idx = Number(p.split('.')[1]);
        if (!Number.isInteger(idx)) return;
        if (p.startsWith('councilApprovedResearch')) this.openCouncilEntries.add(idx);
        if (p.startsWith('internationalResearchEvaluation')) this.openEntries.add(idx);
      });
    }

    this.cdr.markForCheck();
    this.cdr.detectChanges();
    this.revealFirstField(stepPaths);
  }

  /** فتح كاتيجوري ب1/ب2 تلقائيًا عند التركيز على بند ناقص فيها. */
  private expandAwardCategoryForPath(path: string): void {
    const rest = String(path || '').replace(/^scientificActivity\./, '');
    if (rest === path) return;
    const row = this.awardRows.find((r) => rest === r.rel || rest.startsWith(`${r.rel}.`));
    if (row && this.isScoredCategory(row.cat)) this.catOverrides.set(row.cat, true);
  }

  private revealFirstField(paths: string[], attempt = 0): void {
    const schedule = (fn: () => void, ms: number): void => {
      const timer = setTimeout(() => {
        this.revealTimers.delete(timer);
        if (this.destroy$.isStopped) return;
        fn();
      }, ms);
      this.revealTimers.add(timer);
    };
    schedule(
      () => {
        const found = paths.map((p) => this.findFieldElement(p)).filter((el): el is HTMLElement => !!el);

        if (!found.length) {
          if (attempt < 4) this.revealFirstField(paths, attempt + 1);
          else this.scrollToTop();
          return;
        }

        found.sort((a, b) =>
          a === b ? 0 : a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1,
        );
        const target = found[0];

        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
        const focusable = target.matches('input, select, textarea, button')
          ? target
          : target.querySelector<HTMLElement>('input, select, textarea, button');
        focusable?.focus?.({ preventScroll: true });

        target.classList.add('focus-flash');
        schedule(() => target.classList.remove('focus-flash'), 2000);
      },
      attempt === 0 ? 0 : 60,
    );
  }

  private findFieldElement(path: string): HTMLElement | null {
    const parts = path.split('.');
    const last = parts[parts.length - 1];
    const byId = (id: string) => document.getElementById(id);
    const q = (sel: string) => document.querySelector<HTMLElement>(sel);

    if (parts[0] === 'internationalResearchEvaluation') {
      const idx = Number(parts[1]);
      if (!Number.isInteger(idx)) return q('.journals-section');
      const card = byId(`entry-card-${idx}`);
      if (!card) return null;
      return (
        card.querySelector<HTMLElement>(`[formcontrolname="${last}"]`) ??
        card.querySelector<HTMLElement>('.research-card-head') ??
        card
      );
    }

    if (parts[0] === 'councilApprovedResearch') {
      const idx = Number(parts[1]);
      if (!Number.isInteger(idx)) return q('.journals-section');
      const card = byId(`council-card-${idx}`);
      if (!card) return null;
      return (
        card.querySelector<HTMLElement>(`[formcontrolname="${last}"]`) ??
        card.querySelector<HTMLElement>('.research-card-head') ??
        card
      );
    }

    if (parts[0] === 'scientificActivity') {
      if (parts[1] === 'communityActivities') {
        const idx = Number(parts[2]);
        if (Number.isInteger(idx)) {
          if (last === 'administrativePosition') return byId(`adminPos-${idx}`);
          const record = document.querySelectorAll<HTMLElement>('.sa-record')[idx];
          if (record) return record.querySelector<HTMLElement>(`[formcontrolname="${last}"]`);
        }
        return q('.sa-group.full-width');
      }

      if (last === 'proof') {
        return byId(`proof-${parts.slice(1, -1).join('.')}`);
      }

      if (last === 'count') {
        return q('input[formcontrolname="count"].is-invalid') ?? q('input[formcontrolname="count"]');
      }
    }

    return q(`[formcontrolname="${last}"]`);
  }

  getSA(path: string): boolean | number {
    const sa = this.scientificActivityGroup;
    const parts = path.split('.');
    let ctrl: any = sa;
    for (const p of parts) ctrl = ctrl?.get(p);
    return ctrl?.value;
  }

  /* ============================================================
     saveDraft / submit — معالجة awardId مفقود قبل الاتصال بالباك إند
     ============================================================ */
  async saveDraft(): Promise<void> {
    if (this.saving) return;
    this.dismissError();
    // وضع المسودة: النواقص تلميحات فقط، ولا تمنع الحفظ.
    this.submitAttempted = false;

    // المدير أو تعديل طلب تم تقديمه (معلّق): حفظ يحافظ على الحالة
    if (this.isManagerEdit || this.isSubmittedEdit) {
      await this.saveManagerEdit();
      return;
    }

    if (!this.hasAwardId) {
      this.errorMessage =
        'لم يتم تحديد الجائزة. افتح الطلب من صفحة الجوائز بالضغط على «تقديم» في الجائزة المتاحة.';
      this.currentStep = 1;
      this.scrollToTop();
      this.cdr.markForCheck();
      return;
    }

    const confirmed = await this.confirmationService.confirmAction('saveDraft');
    if (!confirmed) return;

    this.saving = true;
    this.cdr.markForCheck();
    this.form.patchValue({ status: 'draft' });

    // إعادة إرسال الملفات المحفوظة من السيرفر مع التعديلات حتى لا تضيع
    await this.materializeSavedProofFiles();

    let formData: FormData;
    try {
      formData = this.buildFormData();
    } catch (e: any) {
      this.saving = false;
      this.errorMessage = this.buildFormDataErrorMessage(e);
      this.currentStep = 1;
      this.scrollToTop();
      this.cdr.markForCheck();
      return;
    }

    this.draftService
      .saveDraft(this.kind, this.applicationId, formData)
      .pipe(
        takeUntil(this.destroy$),
        finalize(() => {
          this.saving = false;
          this.cdr.markForCheck();
        }),
        catchError((err) => {
          this.handleSubmitError(err);
          return of(null);
        }),
      )
      .subscribe((res) => {
        if (!res) return;
        this.applicationId = res.id;
        this.isEditMode = true;
        this.commitProofs();
        this.isDirty = false;
        this.proofErrors = {};
        this.showToast('تم حفظ التغييرات');
        this.notificationService.showSuccess('تم حفظ المسودة بنجاح', 'تم بنجاح');
        // بعد حفظ المسودة ننتقل لصفحة «طلباتي» مباشرة
        this.router.navigate([humanListRoute(this.roleArea)]);
        this.cdr.markForCheck();
      });
  }

  async submit(): Promise<void> {
    if (this.saving) return;
    this.dismissError();

    if (this.isManagerEdit) {
      await this.saveManagerEdit();
      return;
    }

    if (this.previewMode) {
      this.errorMessage = 'وضع المعاينة مفعّل — ارجع للتعديل قبل التقديم.';
      this.cdr.markForCheck();
      return;
    }

    this.submitAttempted = true;

    if (!this.declarationAccepted) {
      this.notificationService.showError(
        'يجب الإقرار بصحة البيانات قبل تقديم الطلب.',
        'الإقرار مطلوب',
      );
      document
        .querySelector('.declaration-check')
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      this.cdr.markForCheck();
      return;
    }

    // فحص صريح لمعرّف الجائزة قبل أي تحقق آخر — يمنع وصول طلب بلا awardId للباك إند
    if (!this.hasAwardId) {
      this.errorMessage =
        'لم يتم تحديد الجائزة. افتح الطلب من صفحة الجوائز بالضغط على «تقديم» في الجائزة المتاحة.';
      this.currentStep = 1;
      this.scrollToTop();
      this.cdr.markForCheck();
      return;
    }

    const ruleErrors = [
      ...this.validateHumanForm('submit'),
      ...this.activityValidationErrors,
      ...this.publishedWorksProofErrors(),
    ];
    if (ruleErrors.length) {
      this.form.markAllAsTouched();
      this.applyRuleErrors(ruleErrors);
      return;
    }

    const confirmed = await this.confirmationService.confirmAction('submitApplication');
    if (!confirmed) return;

    this.saving = true;
    this.cdr.markForCheck();
    this.form.patchValue({ status: 'pending' });

    // إعادة إرسال الملفات المحفوظة من السيرفر مع التعديلات حتى لا تضيع
    await this.materializeSavedProofFiles();

    let formData: FormData;
    try {
      formData = this.buildFormData();
    } catch (e: any) {
      this.saving = false;
      this.errorMessage = this.buildFormDataErrorMessage(e);
      this.currentStep = 1;
      this.scrollToTop();
      this.cdr.markForCheck();
      return;
    }

    const req =
      this.isEditMode && this.applicationId
        ? this.service.updateApplication({ id: this.applicationId, formData })
        : this.service.createApplication({ formData });

    req
      .pipe(
        takeUntil(this.destroy$),
        finalize(() => {
          this.saving = false;
          this.cdr.markForCheck();
        }),
        catchError((err) => {
          this.handleSubmitError(err);
          return of(null);
        }),
      )
      .subscribe((res) => {
        if (!res) return;
        this.notificationService.showSuccess('تم تقديم طلب التشجيعية بنجاح', 'تم بنجاح');

        // بعد التقديم الناجح، نمسح الجائزة المخزّنة حتى لا تُستخدم لطلب جديد بالخطأ
        this.clearStoredAwardId();

        if (this.isEditMode && this.applicationId) {
          this.router.navigateByUrl(humanDetailsRoute(this.roleArea, this.applicationId));
        } else {
          this.router.navigateByUrl(humanListRoute(this.roleArea));
        }
      });
  }

  private buildFormDataErrorMessage(e: any): string {
    if (e?.message === 'AWARD_ID_MISSING') {
      return 'معرّف الجائزة مفقود. أعد فتح الطلب من صفحة الجوائز.';
    }
    if (e?.message === 'AWARD_ID_INVALID') {
      return 'معرّف الجائزة غير صالح. أعد فتح الطلب من صفحة الجوائز.';
    }
    return 'فشل تجهيز بيانات الطلب، حاول مرة أخرى.';
  }

  private async saveManagerEdit(): Promise<void> {
    if (!this.applicationId) return;

    this.submitAttempted = true;
    const ruleErrors = [...this.validateHumanForm('submit'), ...this.activityValidationErrors];
    if (ruleErrors.length) {
      this.form.markAllAsTouched();
      this.applyRuleErrors(ruleErrors);
      return;
    }

    const confirmed = await this.confirmationService.confirm(
      'سيتم حفظ التعديلات التي أجريتها على هذا الطلب. حالة الطلب لن تتغير.',
      {
        title: 'تأكيد حفظ التعديلات',
        confirmText: 'نعم، احفظ التعديلات',
        cancelText: 'إلغاء',
        tone: 'primary',
      },
    );
    if (!confirmed) return;

    this.saving = true;
    this.cdr.markForCheck();
    this.form.patchValue({ status: this.currentStatus });

    // إعادة إرسال الملفات المحفوظة من السيرفر مع التعديلات حتى لا تضيع
    await this.materializeSavedProofFiles();

    let formData: FormData;
    try {
      formData = this.buildFormData();
    } catch (e: any) {
      this.saving = false;
      this.errorMessage = this.buildFormDataErrorMessage(e);
      this.cdr.markForCheck();
      return;
    }

    this.service
      .updateApplication({ id: this.applicationId, formData })
      .pipe(
        takeUntil(this.destroy$),
        finalize(() => {
          this.saving = false;
          this.cdr.markForCheck();
        }),
        catchError((err) => {
          this.handleSubmitError(err);
          return of(null);
        }),
      )
      .subscribe((res) => {
        if (!res) return;
        this.isDirty = false;
        this.proofErrors = {};
        this.showToast('تم حفظ التغييرات');
        this.notificationService.showSuccess('تم حفظ التعديلات بنجاح', 'تم بنجاح');
        this.router.navigateByUrl(humanDetailsRoute(this.roleArea, this.applicationId!));
      });
  }

  private applyRuleErrors(errors: FormFieldError[]): void {
    const sorted = [...errors].sort(
      (a, b) => (this.stepForPath(a.path) ?? 1) - (this.stepForPath(b.path) ?? 1),
    );

    this.backendErrors = {};
    this.backendHints = {};
    this.completionErrors = [];
    const fields: Record<string, string> = {};
    const focusFields: Record<string, string> = {};

    for (const err of sorted) {
      fields[err.key] = err.message;
      focusFields[err.path] = err.message;
      this.completionErrors.push(
        err.hint && err.hint !== err.message ? `${err.message} — ${err.hint}` : err.message,
      );
    }

    this.completionFields = fields;
    this.summaryErrors = sorted;
    this.errorMessage = '';

    const firstStep = this.firstErrorStep(focusFields);
    if (firstStep !== null) this.currentStep = firstStep;

    this.focusFirstError(focusFields);
    this.cdr.markForCheck();
  }

  private firstErrorStep(fields: Record<string, string>): number | null {
    const paths = Object.keys(fields);
    if (!paths.length) return null;
    return Math.min(...paths.map((p) => this.stepForPath(p) ?? 1));
  }

  private stepForPath(path: string): number | null {
    const p = String(path || '');
    if (p.startsWith('councilApprovedResearch') || p.startsWith('internationalResearchEvaluation')) {
      return 2;
    }
    // كل بنود النشاط العلمي والمجتمعي (بما فيها المجتمعية والمناصب) في خطوة واحدة (3)
    if (p.startsWith('scientificActivity')) return 3;
    return 1;
  }

  private handleSubmitError(err: any): void {
    const errorData = err?.error || {};
    const parsed = parseFieldErrors(err);
    const hasFields = Object.keys(parsed.fields).length > 0;
    const isIncomplete = errorData.code === 'INCOMPLETE_PENDING';

    this.backendErrors = parsed.fields;
    this.backendHints = parsed.hints;

    const allErrors = parsed.list.length
      ? parsed.list.map((item) => {
          const message = humanizeValidationMessage(item.message);
          const hint = item.hint ? humanizeValidationMessage(item.hint) : '';
          return hint && hint !== message ? `${message} — ${hint}` : message;
        })
      : [];

    // رسالة الـbackend العامة + التلميح (كانا يُمسحان فيختفي البانر كله).
    const headerParts = [errorData.message, errorData.hint]
      .filter((part) => typeof part === 'string')
      .map((part) => String(part).trim())
      .filter((part, index, list) => part !== '' && list.indexOf(part) === index);
    const summaryMessage = headerParts.join(' — ') || allErrors[0] || '';

    this.summaryErrors = parsed.list.map((item) => ({
      key: item.field,
      path: item.field,
      label: this.formRules.label('encouragingHuman', item.field) || item.field,
      message: humanizeValidationMessage(item.message),
      hint: item.hint ? humanizeValidationMessage(item.hint) : '',
      code: item.code,
    }));

    if (isIncomplete) {
      this.completionErrors = allErrors.length
        ? allErrors
        : (errorData.errors || []).map((item: any) =>
            typeof item === 'string' ? item : item?.message || '',
          );
      this.completionFields = parsed.fields;
      this.form.patchValue({ status: 'draft' });
      this.errorMessage = summaryMessage;
      this.scrollToTop();
    } else if (hasFields || errorData.code === 'VALIDATION_ERROR') {
      this.completionErrors = allErrors;
      this.errorMessage = summaryMessage;
      this.focusFirstError(parsed.fields);
    } else {
      this.summaryErrors = [];
      this.errorMessage = getComponentErrorMessage(err, 'فشل حفظ الطلب، حاول مرة أخرى.');
      this.scrollToTop();
    }
    this.cdr.markForCheck();
  }

  /* ============================================================
     buildFormData — نرمي خطأ لو awardId مفقود/غير صالح بدل ما نبعت ''
     ============================================================ */
  private buildFormData(): FormData {
    const fd = new FormData();
    const raw = this.form.getRawValue();
    const rawAwardId = raw.awardId;
    if (rawAwardId == null || String(rawAwardId).trim() === '') {
      throw new Error('AWARD_ID_MISSING');
    }
    const awardId = this.normalizeAwardId(rawAwardId);
    if (!awardId) {
      throw new Error('AWARD_ID_INVALID');
    }
    fd.append('awardId', awardId);

    fd.append('status', raw.status);

    appendResearchEntries(fd, this.kind.research.council, this.councilEntries);
    appendResearchEntries(fd, this.kind.research.international, this.entries);

    this.appendScientificActivityFormData(fd, raw.scientificActivity || {});
    // ⚠️ ملفات الإثبات تُلحق بالـ payload (multipart) — لازم تتضاف بعد باقي الحقول
    this.appendProofFiles(fd);

    return fd;
  }

  private appendScientificActivityFormData(fd: FormData, sa: any): void {
    const base = 'scientificActivity';
    const setBool = (path: string, value: boolean): void => fd.append(path, String(!!value));
    const readPath = (path: string): unknown => {
      const segments = path
        .replace(`${base}`, '')
        .replace(/^\[/, '')
        .replace(/\]$/, '')
        .split('][');
      return segments.reduce<unknown>((node, key) => {
        if (!node || typeof node !== 'object') return undefined;
        return (node as Record<string, unknown>)[key];
      }, sa);
    };
    const setNum = (path: string, value: number): void => {
      const activePath = path.replace(/\[count\]$/, '[active]');
      if (!readPath(activePath)) return;
      fd.append(path, String(value ?? 0));
    };

    const agp = sa.awardsGrantsPatents || {};
    const isGlobal = agp.isGlobal || {};
    setBool(`${base}[awardsGrantsPatents][isGlobal][active]`, isGlobal.active);
    setNum(`${base}[awardsGrantsPatents][isGlobal][award][count]`, isGlobal.award?.count ?? 0);
    setBool(`${base}[awardsGrantsPatents][isGlobal][award][active]`, isGlobal.award?.active);
    setNum(`${base}[awardsGrantsPatents][isGlobal][grants][count]`, isGlobal.grants?.count ?? 0);
    setBool(`${base}[awardsGrantsPatents][isGlobal][grants][active]`, isGlobal.grants?.active);
    setNum(`${base}[awardsGrantsPatents][isGlobal][patents][count]`, isGlobal.patents?.count ?? 0);
    setBool(`${base}[awardsGrantsPatents][isGlobal][patents][active]`, isGlobal.patents?.active);

    const isRegional = agp.isRegional || {};
    setBool(`${base}[awardsGrantsPatents][isRegional][active]`, isRegional.active);
    setNum(`${base}[awardsGrantsPatents][isRegional][award][count]`, isRegional.award?.count ?? 0);
    setBool(`${base}[awardsGrantsPatents][isRegional][award][active]`, isRegional.award?.active);
    setNum(`${base}[awardsGrantsPatents][isRegional][grants][count]`, isRegional.grants?.count ?? 0);
    setBool(`${base}[awardsGrantsPatents][isRegional][grants][active]`, isRegional.grants?.active);

    const isLocal = agp.isLocal || {};
    setBool(`${base}[awardsGrantsPatents][isLocal][active]`, isLocal.active);
    setNum(`${base}[awardsGrantsPatents][isLocal][award][count]`, isLocal.award?.count ?? 0);
    setBool(`${base}[awardsGrantsPatents][isLocal][award][active]`, isLocal.award?.active);

    const sbm = sa.scientificBodyMembership || {};
    setBool(
      `${base}[scientificBodyMembership][isInternational][active]`,
      sbm.isInternational?.active,
    );
    setNum(
      `${base}[scientificBodyMembership][isInternational][count]`,
      sbm.isInternational?.count ?? 0,
    );
    setBool(`${base}[scientificBodyMembership][isSpecial][active]`, sbm.isSpecial?.active);
    setNum(`${base}[scientificBodyMembership][isSpecial][count]`, sbm.isSpecial?.count ?? 0);
    setBool(`${base}[scientificBodyMembership][isLocal][active]`, sbm.isLocal?.active);
    setNum(`${base}[scientificBodyMembership][isLocal][count]`, sbm.isLocal?.count ?? 0);

    const cp = sa.conferenceParticipation || {};
    setBool(
      `${base}[conferenceParticipation][isInternationalConference][active]`,
      cp.isInternationalConference?.active,
    );
    setNum(
      `${base}[conferenceParticipation][isInternationalConference][count]`,
      cp.isInternationalConference?.count ?? 0,
    );
    setBool(
      `${base}[conferenceParticipation][isLocalConference][active]`,
      cp.isLocalConference?.active,
    );
    setNum(
      `${base}[conferenceParticipation][isLocalConference][count]`,
      cp.isLocalConference?.count ?? 0,
    );
    setBool(
      `${base}[conferenceParticipation][isParticipatingConference][active]`,
      cp.isParticipatingConference?.active,
    );
    setNum(
      `${base}[conferenceParticipation][isParticipatingConference][count]`,
      cp.isParticipatingConference?.count ?? 0,
    );
    setBool(
      `${base}[conferenceParticipation][isInternationalArtsExhibition][active]`,
      cp.isInternationalArtsExhibition?.active,
    );
    setNum(
      `${base}[conferenceParticipation][isInternationalArtsExhibition][count]`,
      cp.isInternationalArtsExhibition?.count ?? 0,
    );
    setBool(
      `${base}[conferenceParticipation][isLocalArtsExhibition][active]`,
      cp.isLocalArtsExhibition?.active,
    );
    setNum(
      `${base}[conferenceParticipation][isLocalArtsExhibition][count]`,
      cp.isLocalArtsExhibition?.count ?? 0,
    );

    const ts = sa.thesisSupervision || {};
    setBool(`${base}[thesisSupervision][isSupervised][active]`, ts.isSupervised?.active);
    setNum(`${base}[thesisSupervision][isSupervised][count]`, ts.isSupervised?.count ?? 0);

    const ra = sa.reviewActivities || {};
    const reviewKeys = [
      'isInternational',
      'isLocal',
      'isThesis',
      'isBook',
      'isPromotionCommittee',
    ];
    reviewKeys.forEach((key) => {
      setBool(`${base}[reviewActivities][${key}][active]`, ra[key]?.active);
      setNum(`${base}[reviewActivities][${key}][count]`, ra[key]?.count ?? 0);
    });

    const fr = sa.fundedResearch || {};
    setBool(`${base}[fundedResearch][isMain][active]`, fr.isMain?.active);
    setNum(`${base}[fundedResearch][isMain][count]`, fr.isMain?.count ?? 0);
    setBool(`${base}[fundedResearch][isParticipant][active]`, fr.isParticipant?.active);
    setNum(`${base}[fundedResearch][isParticipant][count]`, fr.isParticipant?.count ?? 0);
    setBool(`${base}[fundedResearch][isCenterOrLab][active]`, fr.isCenterOrLab?.active);
    setNum(`${base}[fundedResearch][isCenterOrLab][count]`, fr.isCenterOrLab?.count ?? 0);
    setBool(`${base}[fundedResearch][isUni][active]`, fr.isUni?.active);
    setNum(`${base}[fundedResearch][isUni][count]`, fr.isUni?.count ?? 0);

    const publishedWorks = Array.isArray(sa.publishedWorks) ? sa.publishedWorks : [];
    publishedWorks.forEach((w: any, idx: number) => {
      const p = `${base}[publishedWorks][${idx}]`;
      if (w._id) fd.append(`${p}[_id]`, w._id);
      fd.append(`${p}[scope]`, w.scope || '');
      fd.append(`${p}[link]`, w.link || '');
      fd.append(`${p}[publishingHousesName]`, w.publishingHousesName || '');
      fd.append(`${p}[publisherName]`, w.publisherName || '');
      if (w.publishYear !== null && w.publishYear !== undefined && w.publishYear !== '') {
        fd.append(`${p}[publishYear]`, String(w.publishYear));
      }
    });

    // الاستمارة الرسمية: عنوان الكتاب + مستند إثبات لكل عمل تحقيق/ترجمة.
    const translations =
      sa.academicActivities?.bookTranslations ?? sa.bookTranslations ?? [];
    const translationList = Array.isArray(translations) ? translations : [];
    translationList.forEach((t: any, idx: number) => {
      const p = `${base}[academicActivities][bookTranslations][${idx}]`;
      if (t._id) fd.append(`${p}[_id]`, t._id);
      fd.append(`${p}[title]`, t.title || '');
    });

    const community = Array.isArray(sa.communityActivities) ? sa.communityActivities : [];
    community.forEach((row: any, idx: number) => {
      const p = `${base}[communityActivities][${idx}]`;
      if (row._id) fd.append(`${p}[_id]`, row._id);

      // القائمة تسمح باختيار عنوان واحد، لكن العناوين الإضافية المحفوظة تُرسَل كاملة
      // (title[0]، title[1]، ...) حتى لا تُفقد عند الحفظ.
      const titles = this.communityActivityTitlesFor(idx, row);
      titles.forEach((title, titleIdx) => {
        fd.append(`${p}[title][${titleIdx}]`, title);
      });

      const adminPos = this.firstValue(row?.administrativePosition);
      if (adminPos && this.needsAdministrativePositionFor(titles)) {
        fd.append(`${p}[administrativePosition]`, adminPos);
      }

      fd.append(`${p}[count]`, String(row?.count ?? 1));
    });
  }

  /* ============================================================
     ملفات الإثبات
     ------------------------------------------------------------
     - كل ملف يُرسل داخل الـ payload (multipart/form-data) تحت الاسم:
       scientificActivity[<path>][proof]
       مثال: scientificActivity[publishedWorks][0][proof]
     - على الباك إند استخدم multer.any() (أو fields مطابقة) علشان يقبل الأسماء دي.
     - يتم التحقق من النوع والحجم، ومنع تكرار نفس الملف.
     ============================================================ */
  /** حدود وصيغ المرفقات تُقرأ من قواعد النموذج المرسلة من الباك إند. */
  get proofAccept(): string {
    const extensions = this.allowedProofExt;
    return extensions.map((ext) => `.${ext}`).join(',');
  }

  private get allowedProofExt(): string[] {
    const configured = this.formRules.allowedExtensions || [];
    return configured.length
      ? configured.map((ext) => String(ext).replace(/^\./, '').toLowerCase())
      : ['pdf', 'jpg', 'jpeg', 'png'];
  }

  private get allowedProofMime(): string[] {
    const configured = this.formRules.allowedMimeTypes || [];
    return configured.length
      ? configured.map((mime) => String(mime).toLowerCase())
      : ['application/pdf', 'image/jpeg', 'image/png'];
  }

  private get maxProofSize(): number {
    return this.formRules.maxFileSize || 100 * 1024 * 1024;
  }

  private get maxProofSizeMb(): number {
    return this.formRules.maxFileSizeMb || 100;
  }

  private proofFiles = new Map<string, File[]>();
  private savedProofs = new Map<string, SavedProof[]>();
  proofLoadingKey: string | null = null;

  proofFilesOf(key: string): File[] {
    return this.proofFiles.get(key) ?? [];
  }
  savedProofsOf(key: string): SavedProof[] {
    return this.savedProofs.get(key) ?? [];
  }

  /** فتح إثبات محفوظ في نافذة المعاينة المشتركة. */
  viewSavedProof(key: string, index: number): void {
    const proof = this.savedProofsOf(key)[index];
    if (!proof || this.proofLoadingKey) return;

    if (proof.file) {
      this.previewService.open(proof.file, proof.name);
      return;
    }
    if (!proof.url && !proof.id) return;

    const loadingKey = `${key}.${index}`;
    this.proofLoadingKey = loadingKey;
    this.cdr.markForCheck();
    this.fileService
      .fetchAttachmentViewBlob({ id: proof.id, url: proof.url })
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (blob) => {
          this.proofLoadingKey = null;
          this.previewService.open(blob, proof.name);
          this.cdr.markForCheck();
        },
        error: async (err) => {
          this.proofLoadingKey = null;
          const message = await this.fileService.parseBlobError(err);
          this.notificationService.showError(message, 'تعذّر فتح الإثبات');
          this.cdr.markForCheck();
        },
      });
  }

  private isAllowedProof(file: File): boolean {
    const ext = (file.name.split('.').pop() || '').toLowerCase();
    const extOk = this.allowedProofExt.includes(ext);
    const mimeOk = !file.type || this.allowedProofMime.includes(file.type.toLowerCase());
    return extOk && mimeOk;
  }

  private sameFile(a: File, b: File): boolean {
    return a.name === b.name && a.size === b.size && a.lastModified === b.lastModified;
  }

  onProofSelected(key: string, event: Event): void {
    const input = event.target as HTMLInputElement;
    const picked = Array.from(input.files ?? []);
    input.value = '';
    if (!picked.length) return;

    const wrongType = picked.filter((f) => !this.isAllowedProof(f));
    const typed = picked.filter((f) => this.isAllowedProof(f));
    const tooBig = typed.filter((f) => f.size > this.maxProofSize);
    const sized = typed.filter((f) => f.size <= this.maxProofSize);

    const existing = this.proofFilesOf(key);
    const fresh = sized.filter((f) => !existing.some((e) => this.sameFile(e, f)));

    if (wrongType.length) {
      // رسالة خطأ واضحة تحت زرار الرفع بدل الرسالة العامة.
      this.proofErrors[key] = `الملف «${wrongType[0].name}» غير مدعوم. المسموح: PDF أو JPG أو PNG.`;
    } else if (tooBig.length) {
      this.proofErrors[key] = `الملف «${tooBig[0].name}» أكبر من ${this.maxProofSizeMb} ميجابايت.`;
    } else {
      delete this.proofErrors[key];
    }

    if (fresh.length) {
      this.proofFiles.set(key, [...existing, ...fresh]);
      this.showToast('تم رفع الإثبات');
    }
    this.cdr.markForCheck();
  }

  removeProof(key: string, index: number): void {
    const next = this.proofFilesOf(key).filter((_, i) => i !== index);
    if (next.length) this.proofFiles.set(key, next);
    else this.proofFiles.delete(key);
    this.cdr.markForCheck();
  }

  /** حذف إثبات محفوظ محليًا لاستبداله بآخر فورًا. */
  removeSavedProof(key: string, index: number): void {
    const next = this.savedProofsOf(key).filter((_, i) => i !== index);
    if (next.length) this.savedProofs.set(key, next);
    else this.savedProofs.delete(key);
    this.cdr.markForCheck();
  }

  private shiftProofRows(prefix: string, removed: number): void {
    const re = new RegExp(`^${prefix.replace(/\./g, '\\.')}\\.(\\d+)$`);

    const shift = <T>(map: Map<string, T>): Map<string, T> => {
      const next = new Map<string, T>();
      map.forEach((value, key) => {
        const m = key.match(re);
        if (!m) {
          next.set(key, value);
          return;
        }
        const idx = Number(m[1]);
        if (idx === removed) return;
        next.set(idx > removed ? `${prefix}.${idx - 1}` : key, value);
      });
      return next;
    };

    this.proofFiles = shift(this.proofFiles);
    this.savedProofs = shift(this.savedProofs);
  }

  private commitProofs(): void {
    this.proofFiles.forEach((files, key) => {
      this.savedProofs.set(key, [
        ...this.savedProofsOf(key),
        ...files.map((f) => ({ name: f.name, url: '', file: f })),
      ]);
    });
    this.proofFiles.clear();
    this.proofErrors = {};
    this.cdr.markForCheck();
  }

  private proofFieldName(key: string): string {
    return `scientificActivity${key.split('.').map((s) => `[${s}]`).join('')}[proof]`;
  }

  /** هل هذا الـ key لا يزال موجود فعلياً في الفورم (صف لسه موجود / نشاط لسه مفعّل)؟ */
  private isProofKeyLive(key: string): boolean {
    const row = key.match(/^(publishedWorks|communityActivities)\.(\d+)$/);
    if (row) {
      const arr = this.scientificActivityGroup.get(row[1]) as FormArray | null;
      return !!arr && Number(row[2]) < arr.length;
    }
    const translation = key.match(/^(?:academicActivities\.)?bookTranslations\.(\d+)$/);
    if (translation) {
      return Number(translation[1]) < this.bookTranslations.length;
    }
    return this.getSA(`${key}.active`) === true;
  }

  private appendProofFiles(fd: FormData): void {
    const append = (key: string, files: Array<File | undefined>): void => {
      if (!this.isProofKeyLive(key)) return;
      const field = this.proofFieldName(key);
      files.forEach((file) => {
        if (!file) return;
        if (!this.isAllowedProof(file) || file.size > this.maxProofSize) return;
        fd.append(field, file, file.name);
      });
    };

    // ملفات جديدة اختارها المستخدم في هذه الجلسة
    this.proofFiles.forEach((files, key) => append(key, files));

    // الملفات المحفوظة (المجلوبة من السيرفر) تُعاد مع التعديلات —
    // بدونها يسقط الإثبات من الطلب ويضيع الملف المحفوظ عند حفظ التعديلات
    this.savedProofs.forEach((proofs, key) =>
      append(key, proofs.map((p) => p.file)),
    );
  }

  /**
   * تحويل الإثباتات المحفوظة (روابط من السيرفر) إلى ملفات فعلية قبل الحفظ —
   * حفظ التعديلات يعيد إرسالها تحت نفس حقل [proof] حتى لا تسقط من الطلب.
   * فشل جلب ملف واحد لا يوقف الحفظ — يُرسل الباقي كما هو.
   */
  private async materializeSavedProofFiles(): Promise<void> {
    const pending: Array<{ proof: SavedProof }> = [];
    this.savedProofs.forEach((proofs, key) => {
      if (!this.isProofKeyLive(key)) return;
      proofs.forEach((proof) => {
        if (!proof.file && (proof.url || proof.id)) pending.push({ proof });
      });
    });
    if (!pending.length) return;

    await Promise.all(
      pending.map(async ({ proof }) => {
        try {
          const blob = await firstValueFrom(
            this.fileService
              .fetchAttachmentViewBlob({ id: proof.id, url: proof.url })
              .pipe(takeUntil(this.destroy$)),
          );
          if (!blob) return;
          // الـmime من الامتداد نفسه — السيرفر قد يعيد content-type عام
          // (application/octet-stream) فيرفضه فحص isAllowedProof
          const ext = (proof.name.split('.').pop() || '').toLowerCase();
          const extMime: Record<string, string> = {
            pdf: 'application/pdf',
            jpg: 'image/jpeg',
            jpeg: 'image/jpeg',
            png: 'image/png',
          };
          proof.file = new File([blob], proof.name, {
            type: extMime[ext] || blob.type || '',
          });
        } catch {
          // تجاهل — الملف يبقى بدون إعادة إرسال
        }
      }),
    );
    this.cdr.markForCheck();
  }

  /* ============================================================
     مراجعة الطلب — نماذج عرض فقط (لا تغيّر الفورم أو الإرسال)
     ============================================================ */
  private static readonly REVIEW_LABELS: Record<string, string> = {
    fullName: 'الاسم الكامل',
    email: 'البريد الإلكتروني',
    phoneNumber: 'رقم الهاتف',
    scientificDegree: 'الدرجة العلمية',
    university: 'الجامعة',
    college: 'الكلية',
    department: 'القسم',
    researchTitle: 'عنوان البحث',
    researchUrl: 'رابط البحث',
    journalTitle: 'عنوان المجلة',
    journalUrl: 'رابط المجلة',
    journal_ISSN: 'ISSN',
    impactFactor: 'معامل التأثير',
    pageCountFrom: 'صفحة البداية',
    pageCountTo: 'صفحة النهاية',
    DOIFactor: 'DOI',
    publishDate: 'تاريخ النشر',
    researcherRole: 'دور الباحث',
    isSpecialized: 'متخصصة',
    isScopusIndexed: 'مفهرسة في Scopus',
    quartile: 'الربع (Quartile)',
    councilRatingBand: 'تقييم المجلس الأعلى',
    scope: 'نوع النشر',
    link: 'رابط النشر',
    publishingHousesName: 'دار النشر',
    publisherName: 'الناشر',
    publishYear: 'سنة النشر',
    title: 'العنوان',
    administrativePosition: 'المنصب الإداري',
    count: 'العدد',
    isGlobal: 'جوائز ومنح دولية',
    isRegional: 'جوائز ومنح إقليمية',
    isLocal: 'جوائز ومنح محلية',
    publishedWorks: 'المؤلفات العلمية',
    bookTranslations: 'الترجمات',
    communityActivities: 'الأنشطة المجتمعية',
  };

  get reviewIdentity(): ReviewIdentityVm {
    const g = this.personalDataGroup;
    const read = (key: string): string =>
      String(g.get(key)?.value ?? '')
        .trim();
    const name = read('fullName');

    return {
      name: name || '—',
      initial: name ? name.charAt(0) : '؟',
      college: read('college'),
      department: read('department'),
      degree: read('scientificDegree'),
      university: read('university'),
      email: read('email'),
      phone: read('phoneNumber'),
    };
  }

  get reviewResearchCount(): number {
    return (
      this.reviewResearchPapers('councilApprovedResearch').length +
      this.reviewResearchPapers('internationalResearchEvaluation').length
    );
  }

  get reviewActivityCount(): number {
    return this.reviewActivityTiles().reduce((sum, tile) => sum + tile.count, 0);
  }

  get reviewSections(): ReviewSectionVm[] {
    const sections: ReviewSectionVm[] = [];

    const councilCount = this.reviewResearchPapers('councilApprovedResearch').length;
    if (councilCount > 0) {
      sections.push({
        id: 'council-research',
        formPath: 'councilApprovedResearch',
        title: this.councilResearchSectionTitle,
        icon: this.kind.steps[1]?.icon || 'fa-solid fa-landmark',
        count: councilCount,
        step: 2,
        subStep: 1,
        kind: 'research',
      });
    }

    const internationalCount = this.reviewResearchPapers('internationalResearchEvaluation').length;
    if (internationalCount > 0) {
      sections.push({
        id: 'international-research',
        formPath: 'internationalResearchEvaluation',
        title: this.internationalResearchSectionTitle,
        icon: this.kind.steps[2]?.icon || 'fa-solid fa-earth-europe',
        count: internationalCount,
        step: 2,
        subStep: 2,
        kind: 'research',
      });
    }

    if (this.reviewActivityCount > 0) {
      sections.push({
        id: 'scientific-activities',
        formPath: 'scientificActivity',
        title: this.stepScientificTitle,
        icon: this.kind.steps[3]?.icon || 'fa-solid fa-flask',
        count: this.reviewActivityCount,
        step: 3,
        subStep: null,
        kind: 'activities',
      });
    }

    return sections;
  }

  scrollToReviewSection(id: string): void {
    if (typeof document === 'undefined') return;
    document.getElementById(`review-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  editReviewSection(section: ReviewSectionVm): void {
    if (section.subStep !== null) {
      if (this.currentStep !== 2) {
        this.goToStep(2);
        this.goToSubStep(section.subStep);
      } else {
        this.goToSubStep(section.subStep);
      }
      return;
    }
    this.goToStep(section.step);
  }

  reviewResearchPapers(formPath: string): ReviewPaperVm[] {
    if (formPath === 'councilApprovedResearch') {
      return this.reviewPapersFor(this.councilEntries, 'councilApprovedResearch.*');
    }
    return this.reviewPapersFor(this.entries, 'internationalResearchEvaluation.*');
  }

  reviewActivityTiles(): ReviewActivityTileVm[] {
    const tiles: ReviewActivityTileVm[] = [];
    const sa = this.scientificActivityGroup;

    const awards = sa.get('awardsGrantsPatents') as FormGroup | null;
    if (awards) {
      this.humanScopes.forEach((scope) => {
        const group = awards.get(scope.key) as FormGroup | null;
        if (!group || group.get('active')?.value !== true) return;

        const entries: ReviewActivityEntryVm[] = [];
        let total = 0;
        scope.items.forEach((item) => {
          const itemGroup = group.get(item.key) as FormGroup | null;
          if (!itemGroup || itemGroup.get('active')?.value !== true) return;
          const count = Math.max(0, Number(itemGroup.get('count')?.value) || 0);
          if (count === 0) return;
          total += count;
          entries.push({
            label: item.label,
            detail: String(count),
            ltr: true,
          });
        });

        if (total > 0) {
          tiles.push({
            id: `awards-${scope.key}`,
            title: this.reviewLabel('scientificActivity.awardsGrantsPatents', scope.key),
            count: total,
            entries,
          });
        }
      });
    }

    this.humanGroups.forEach((groupConfig) => {
      const group = sa.get(groupConfig.key) as FormGroup | null;
      if (!group) return;

      const entries: ReviewActivityEntryVm[] = [];
      let total = 0;
      groupConfig.items.forEach((item) => {
        const itemGroup = group.get(item.key) as FormGroup | null;
        if (!itemGroup || itemGroup.get('active')?.value !== true) return;
        const count = Math.max(0, Number(itemGroup.get('count')?.value) || 0);
        if (count === 0) return;
        total += count;
        entries.push({ label: item.label, detail: String(count), ltr: true });
      });

      if (total > 0) {
        tiles.push({
          id: groupConfig.key,
          title: groupConfig.title,
          count: total,
          entries,
        });
      }
    });

    const arraySpecs: { key: string; array: FormArray; prefix: string }[] = [
      {
        key: 'publishedWorks',
        array: this.publishedWorks,
        prefix: 'scientificActivity.publishedWorks.*',
      },
      {
        key: 'bookTranslations',
        array: this.bookTranslations,
        prefix: 'scientificActivity.academicActivities.bookTranslations.*',
      },
      {
        key: 'communityActivities',
        array: this.communityActivities,
        prefix: 'scientificActivity.communityActivities.*',
      },
    ];

    arraySpecs.forEach((spec) => {
      if (spec.array.length === 0) return;
      const entries: ReviewActivityEntryVm[] = spec.array.controls.map((control, index) => {
        const group = control as FormGroup;
        const fields = this.reviewFields(group, spec.prefix);
        return {
          label: fields[0]?.value || fields[1]?.value || `عنصر ${index + 1}`,
          detail: fields
            .slice(1, 4)
            .map((field) => `${field.label}: ${field.value}`)
            .join(' · '),
          ltr: fields[0]?.ltr ?? false,
        };
      });

      tiles.push({
        id: spec.key,
        title: this.reviewLabel('scientificActivity', spec.key),
        count: spec.array.length,
        entries,
      });
    });

    return tiles;
  }

  private reviewPapersFor(array: FormArray, labelPrefix: string): ReviewPaperVm[] {
    const papers: ReviewPaperVm[] = [];

    array.controls.forEach((control) => {
      const group = control as FormGroup;
      if (!this.reviewHasMeaningfulData(group, labelPrefix)) return;

      const fields = this.reviewFields(group, labelPrefix);
      if (fields.length === 0) return;

      const textFields = fields.filter(
        (field) => this.reviewRule(labelPrefix, field.key)?.type === 'text' && !field.ltr,
      );
      const titleField = textFields[0];
      const journalField = textFields[1];
      const dateField = fields.find(
        (field) => this.reviewRule(labelPrefix, field.key)?.type === 'date',
      );
      const usedKeys = new Set(
        [titleField?.key, journalField?.key, dateField?.key].filter(
          (key): key is string => !!key,
        ),
      );

      papers.push({
        title: titleField?.value || fields[0]?.value || 'بدون عنوان',
        meta: [journalField?.value, dateField?.value].filter((value): value is string => !!value),
        chips: fields
          .filter((field) => field.order >= 0)
          .sort((a, b) => a.order - b.order),
        fields: fields.filter((field) => field.order < 0 && !usedKeys.has(field.key)),
      });
    });

    return papers;
  }

  private reviewHasMeaningfulData(group: FormGroup, prefix: string): boolean {
    return Object.entries(group.controls).some(([key, control]) => {
      const rule = this.reviewRule(prefix, key);
      const label = this.reviewLabel(prefix, key);
      if (this.reviewIsHidden(key, label, rule)) return false;

      const value = control.value;
      if (value === null || value === undefined || value === '' || value === false || value === 0) {
        return false;
      }
      if (Array.isArray(value) && value.length === 0) return false;
      if (typeof value === 'object') return false;
      if (rule?.allowedValues?.length && rule.allowedValues.indexOf(String(value)) === 0) {
        return false;
      }
      return String(value).trim().length > 0;
    });
  }

  private reviewFields(group: FormGroup, prefix: string): ReviewFieldVm[] {
    const fields: ReviewFieldVm[] = [];

    Object.entries(group.controls).forEach(([key, control]) => {
      const rule = this.reviewRule(prefix, key);
      const label = this.reviewLabel(prefix, key);
      if (this.reviewIsHidden(key, label, rule)) return;

      let value = this.reviewTextOf(control);
      if (!value) return;

      // دور الباحث بصياغة الاستمارة الرسمية (باحث وحيد / مراسل / مشارك)
      if (key === 'researcherRole') value = this.researcherRoleLabelOf(value);

      const isBoolean = control.value === true || control.value === false;
      if (isBoolean && control.value !== true) return;

      if (
        rule?.allowedValues?.some((allowed) => allowed.toLowerCase() === value.toLowerCase()) &&
        /^[a-z0-9-]+$/i.test(value)
      ) {
        value = value.toUpperCase();
      }

      // قيم النشر تُعرض بالعربية في المراجعة بدل الأكواد الإنجليزية
      if (key === 'scope') {
        const scopeLabel = this.publicationScopeLabel(value);
        if (scopeLabel && scopeLabel !== '—') value = scopeLabel;
      }

      const order = this.reviewChipOrder(key, label, rule);
      fields.push({
        key,
        label,
        value,
        chipText: isBoolean ? label : `${label}: ${value}`,
        ltr: isBoolean ? false : this.reviewIsLtr(key, label, value, rule),
        tone: order === 0 ? 'gold' : 'plain',
        order,
        href: isBoolean ? '' : this.reviewHref(value),
      });
    });

    return fields;
  }

  /** رابط قابل للنقر إن كانت القيمة رابطًا. */
  private reviewHref(value: string): string {
    const v = String(value || '').trim();
    if (!v) return '';
    if (/^https?:\/\//i.test(v)) return v;
    if (/^www\./i.test(v)) return `https://${v}`;
    return '';
  }

  private reviewTextOf(control: AbstractControl | null | undefined): string {
    if (!control) return '';
    const value = control.value;

    if (control instanceof FormArray || Array.isArray(value)) {
      const items: unknown[] = Array.isArray(value) ? value : [];
      return items
        .map((item) => {
          if (item && typeof item === 'object') {
            const record = item as Record<string, unknown>;
            return String(
              record['nameAr'] || record['nameEn'] || record['name'] || record['title'] || '',
            ).trim();
          }
          return String(item ?? '').trim();
        })
        .filter(Boolean)
        .join('، ');
    }

    if (value === null || value === undefined) return '';
    if (typeof value === 'boolean') return value ? 'نعم' : '';
    if (typeof value === 'object') return '';
    return String(value).trim();
  }

  private reviewRule(prefix: string, key: string) {
    return this.formRules.field('encouragingHuman', `${prefix}.${key}`);
  }

  private reviewLabel(prefix: string, key: string): string {
    const path = `${prefix}.${key}`;
    const fromRules = this.formRules.label('encouragingHuman', path);
    if (fromRules && fromRules !== path && !fromRules.includes('.')) return fromRules;
    return (
      HumanEncouragingApplicationFormComponent.REVIEW_LABELS[key] || this.reviewPrettyKey(key)
    );
  }

  private reviewPrettyKey(key: string): string {
    return (
      key
        .replace(/^is/, '')
        .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
        .replace(/[_-]+/g, ' ')
        .trim() || key
    );
  }

  private reviewIsHidden(key: string, label: string, rule?: { type?: string }): boolean {
    if (!key || key.startsWith('_')) return true;
    const haystack = `${key} ${label} ${rule?.type ?? ''}`.toLowerCase();
    if (
      rule?.type === 'file' ||
      /attachment|proof|pdf|image|file|مرفق|إثبات/.test(haystack)
    ) {
      return true;
    }
    return this.reviewIsScoreLike(key, label);
  }

  private reviewIsScoreLike(key: string, label: string): boolean {
    const haystack = `${key} ${label}`.toLowerCase();
    if (/scientificdegree|الدرجة العلمية/.test(haystack)) return false;
    return /score|point|rating|grade|درجة|تقييم|نقاط/.test(haystack);
  }

  private reviewChipOrder(key: string, label: string, rule?: { type?: string }): number {
    const haystack = `${key} ${label}`.toLowerCase();
    if (/scopus|quartile|الربع/.test(haystack)) return 0;
    if (rule?.type === 'number' || /impact|تأثير/.test(haystack)) return 1;
    if (rule?.type === 'boolean') return 2;
    return -1;
  }

  private reviewIsLtr(
    key: string,
    label: string,
    value: string,
    rule?: { type?: string; format?: string },
  ): boolean {
    const haystack = `${key} ${label}`.toLowerCase();
    if (rule?.type === 'date' || rule?.type === 'number' || rule?.type === 'email') return true;
    if (rule?.format === 'url' || rule?.format === 'email' || rule?.format === 'isoDate') {
      return true;
    }
    if (/https?:|www\.|doi|issn|scopus|quartile|url|link|@/i.test(`${haystack} ${value}`)) {
      return true;
    }
    return /^[0-9.,\-/:%+]+$/.test(value);
  }

  trackByIndex(_: number, item: any): string {
    return item._id || String(_);
  }
}