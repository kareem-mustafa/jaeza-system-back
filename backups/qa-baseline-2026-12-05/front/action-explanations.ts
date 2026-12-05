// شرح كل إجراء مهم — في ملف واحد مركزي.
//
// أي زر مهم (تقديم، حفظ مسودة، حذف، تعيين/استبدال محكّم، تظلم، تغيير حالة،
// إنشاء/حذف تقرير) تأخذ شرحه من هنا، فالرسائل غير متكررة في كل مكوّن.
//
// الشكل المطلوب في الحوار (المودال):
//  - الحالة قبل الإجراء وبعده
//  - هل يمكن التراجع عنه أم لا
//  - الإجراء البديل إذا لم تكن ترغب في تنفيذه

export type ActionTone = 'primary' | 'danger' | 'warning';

export interface ActionExplanation {
  /** عنوان المودال */
  title: string;
  /** نص السؤال الأساسي */
  message: string;
  /** الحالة قبل الإجراء */
  statusBefore?: string;
  /** الحالة بعد الإجراء */
  statusAfter?: string;
  /** هل الإجراء قابل للتراجع؟ */
  reversible: boolean;
  /** نص «لا يمكن التراجع» (لما reversible = false) */
  undoWarning?: string;
  /** الإجراء البديل إذا لم يكن المستخدم راغبًا في تنفيذ الإجراء */
  alternative?: string;
  /** نص زر التأكيد */
  confirmText: string;
  /** نص زر الإلغاء */
  cancelText: string;
  /** نبرة الحوار (المودال) */
  tone: ActionTone;
  /** أيقونة رأس المودال (تتجاوز الافتراضي حسب النبرة) */
  icon?: string;
  /** تلميح صغير على الزر نفسه (title attribute) */
  tooltip: string;
}

export type ActionKey =
  | 'submitApplication'
  | 'saveDraft'
  | 'deleteApplication'
  | 'assignJudges'
  | 'replaceJudge'
  | 'submitGrievance'
  | 'changeStatus'
  | 'createReport'
  | 'deleteReport'
  | 'startJudging'
  | 'finishJudging'
  | 'deleteResearchEntry';

export const ACTION_EXPLANATIONS: Record<ActionKey, ActionExplanation> = {
  /* ───────── تقديم الطلب ───────── */
  submitApplication: {
    title: 'تأكيد تقديم الطلب',
    message: 'هل أنت متأكد من تقديم الطلب؟',
    statusBefore: 'مسودة',
    statusAfter: 'معلّق (قيد المراجعة)',
    reversible: false,
    undoWarning: 'لا يمكن التعديل في الطلب بعد التقديم.',
    alternative: 'إذا كانت لا تزال هناك نواقص، فألغِ و«احفظ كمسودة» أولًا.',
    confirmText: 'نعم، قدّم الطلب',
    cancelText: 'إلغاء',
    tone: 'primary',
    icon: 'fa-solid fa-paper-plane',
    tooltip: 'تقديم الطلب للمراجعة — بعد التقديم لا يمكن التعديل فيه',
  },

  /* ───────── حفظ كمسودة ───────── */
  saveDraft: {
    title: 'حفظ الطلب كمسودة',
    message: 'سيُحفظ الطلب كمسودة ويمكن العودة إليه وإكماله في أي وقت.',
    statusBefore: 'الطلب الحالي',
    statusAfter: 'مسودة',
    reversible: true,
    undoWarning: '',
    alternative: 'إذا كنت ترغب في إرسال الطلب للمراجعة الآن، فاستخدم «تقديم الطلب».',
    confirmText: 'نعم، احفظ كمسودة',
    cancelText: 'إلغاء',
    tone: 'primary',
    tooltip: 'حفظ الطلب كمسودة — يمكن العودة إليه وإكماله في أي وقت',
  },

  /* ───────── حذف الطلب ───────── */
  deleteApplication: {
    title: 'تأكيد حذف الطلب',
    message: 'هل أنت متأكد من حذف الطلب؟',
    statusBefore: 'الطلب موجود',
    statusAfter: 'سيُحذف الطلب نهائيًا',
    reversible: false,
    undoWarning: 'الحذف نهائي ولا يمكن العودة إلى الطلب بعد ذلك.',
    alternative: 'إذا كنت تحتاج إلى الاحتفاظ بالبيانات، احفظه كمسودة بدلًا من حذفه.',
    confirmText: 'نعم، احذف الطلب',
    cancelText: 'إلغاء',
    tone: 'danger',
    tooltip: 'حذف الطلب نهائيًا — لا يمكن استعادته',
  },

  /* ───────── تعيين المحكّمين ───────── */
  assignJudges: {
    title: 'تأكيد تعيين المحكّمين',
    message: 'هل أنت متأكد من تعيين المحكّمين على الطلب؟',
    statusBefore: 'الطلب من غير محكّمين',
    statusAfter: 'سيُعيَّن على الطلب 3 محكّمين نشطين',
    reversible: true,
    undoWarning: '',
    alternative: 'يمكن تغيير التعيين في أي وقت من الحوار نفسه.',
    confirmText: 'نعم، عيّن المحكّمين',
    cancelText: 'إلغاء',
    tone: 'primary',
    tooltip: 'تعيين 3 محكّمين نشطين على الطلب',
  },

  /* ───────── استبدال محكّم ───────── */
  replaceJudge: {
    title: 'تأكيد استبدال المحكّم',
    message: 'هل أنت متأكد من استبدال المحكّم؟',
    statusBefore: 'سيُحذف المحكّم الحالي من القائمة النشطة',
    statusAfter: 'سيُعيَّن المحكّم الجديد (3 محكّمين نشطين)',
    reversible: true,
    undoWarning: '',
    alternative: 'إذا كان المحكّم لا يزال يرغب في الإكمال، فدعه في القائمة النشطة.',
    confirmText: 'نعم، استبدل المحكّم',
    cancelText: 'إلغاء',
    tone: 'warning',
    tooltip: 'استبدال أحد المحكّمين — وسيُسجَّل القديم في سجل الاستبدالات',
  },

  /* ───────── التظلم ───────── */
  submitGrievance: {
    title: 'تأكيد تقديم التظلم',
    message: 'هل أنت متأكد من تقديم التظلم؟',
    statusBefore: 'الطلب قيد المراجعة',
    statusAfter: 'سيتحوّل الطلب إلى «قيد تظلم»',
    reversible: false,
    undoWarning: 'لا يمكن التعديل في الطلب بعد التظلم حتى ترد اللجنة.',
    alternative: 'إذا كنت ترغب في تصحيح البيانات، فاستخدم «تعديل بعد التظلم» عندما تفتح لك الإدارة ذلك.',
    confirmText: 'نعم، قدّم التظلم',
    cancelText: 'إلغاء',
    tone: 'warning',
    tooltip: 'تقديم تظلم على نتيجة الطلب',
  },

  /* ───────── تغيير حالة الطلب ───────── */
  changeStatus: {
    title: 'تأكيد تغيير حالة الطلب',
    message: 'هل أنت متأكد من تغيير حالة الطلب؟',
    statusBefore: 'الحالة الحالية',
    statusAfter: 'الحالة الجديدة',
    reversible: true,
    undoWarning: '',
    alternative: 'إذا أخطأت، فهناك إمكانية لإعادة الحالة القديمة من المكان نفسه.',
    confirmText: 'نعم، غيّر الحالة',
    cancelText: 'إلغاء',
    tone: 'warning',
    tooltip: 'تغيير حالة الطلب — البديل هو الرجوع للحالة القديمة',
  },

  /* ───────── إنشاء تقرير ───────── */
  createReport: {
    title: 'تأكيد إنشاء التقرير',
    message: 'هل أنت متأكد من إنشاء تقرير التقييم؟',
    statusBefore: 'لا يوجد تقرير لهذا الطلب',
    statusAfter: 'سيتولّد التقرير ويُحفظ باسمك',
    reversible: true,
    undoWarning: '',
    alternative: 'يمكنك حذف التقرير الذي أنشأته في أي وقت.',
    confirmText: 'نعم، أنشئ التقرير',
    cancelText: 'إلغاء',
    tone: 'primary',
    tooltip: 'إنشاء تقرير التقييم (PDF) وحفظه باسمك',
  },

  /* ───────── حذف تقرير ───────── */
  deleteReport: {
    title: 'تأكيد حذف التقرير',
    message: 'هل أنت متأكد من حذف التقرير؟',
    statusBefore: 'التقرير موجود',
    statusAfter: 'سيُحذف التقرير من الخادم نهائيًا',
    reversible: false,
    undoWarning: 'الحذف نهائي ولا يمكن استعادة التقرير بعد ذلك.',
    alternative: 'إذا كنت بحاجة إلى نسخة، فحمّلها أولًا قبل الحذف.',
    confirmText: 'نعم، احذف التقرير',
    cancelText: 'إلغاء',
    tone: 'danger',
    tooltip: 'حذف التقرير نهائيًا',
  },

  /* ───────── بدء / إنهاء التحكيم ───────── */
  startJudging: {
    title: 'تأكيد بدء التحكيم',
    message: 'هل أنت متأكد من بدء التحكيم على الطلب؟',
    statusBefore: 'لم يبدأ التحكيم',
    statusAfter: 'بدأ التحكيم',
    reversible: false,
    undoWarning: 'لا يمكن العودة إلى حالة «لم يبدأ» بعد البدء.',
    alternative: 'إذا لم تكن جاهزًا بعد، فدع الطلب كما هو.',
    confirmText: 'نعم، ابدأ التحكيم',
    cancelText: 'إلغاء',
    tone: 'primary',
    icon: 'fa-solid fa-gavel',
    tooltip: 'بدء التحكيم على الطلب',
  },

  finishJudging: {
    title: 'تأكيد إنهاء التحكيم',
    message: 'هل أنت متأكد من إنهاء التحكيم؟',
    statusBefore: 'بدأ التحكيم',
    statusAfter: 'أنهى التحكيم',
    reversible: false,
    undoWarning: 'لا يمكن تعديل تقييمك بعد الإنهاء.',
    alternative: 'إذا لم تكتمل مهمتك بعد، فأكمل التحكيم أولًا.',
    confirmText: 'نعم، أنهِ التحكيم',
    cancelText: 'إلغاء',
    tone: 'warning',
    icon: 'fa-solid fa-flag-checkered',
    tooltip: 'إنهاء التحكيم — لا يمكن تعديل التقييم بعده',
  },

  /* ───────── حذف بحث ───────── */
  deleteResearchEntry: {
    title: 'تأكيد حذف البحث',
    message: 'هل أنت متأكد من حذف البحث من الطلب؟',
    statusBefore: 'البحث موجود في الطلب',
    statusAfter: 'سيُحذف البحث من الطلب',
    reversible: false,
    undoWarning: 'الحذف نهائي ولا يمكن استعادة البحث بعد ذلك.',
    alternative: 'إذا أخطأت، فألغِ الحذف.',
    confirmText: 'نعم، احذف البحث',
    cancelText: 'إلغاء',
    tone: 'danger',
    tooltip: 'حذف بحث من الطلب',
  },
};

/* يساعد في بناء نص الحوار (المودال) من ملف الإعدادات */
export const actionExplanation = (key: ActionKey): ActionExplanation =>
  ACTION_EXPLANATIONS[key];
