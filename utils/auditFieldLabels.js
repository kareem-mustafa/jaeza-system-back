// مصدر واحد لأسماء حقول سجل التعديلات.
// الاسم يُحفظ داخل كل صف وقت الكتابة (AuditLog.fieldLabel) بدل ما يتحسب عند القراءة،
// عشان أي حقل — بما فيه حقول الأبحاث — يظهر باسمه وما بيقولش «حقل غير معروف».

const AUDIT_FIELD_LABELS = {
  // عام / مشترك
  created: "إنشاء المستند",
  status: "الحالة",
  statusReason: "سبب الحالة",
  grievanceReason: "سبب التظلم",
  applicant: "المتقدم",
  applicantId: "المتقدم",
  userId: "المتقدم",
  prize: "الجائزة",
  prizeId: "الجائزة",
  awardId: "الجائزة",
  sector: "القطاع",
  sectorId: "القطاع",
  categoryId: "القطاع",
  referenceCode: "كود الطلب",
  nextEligibleYear: "سنة الإفراج",
  lastParticipationYear: "سنة آخر مشاركة",
  reason: "السبب",
  active: "الحالة",
  // تحكيم
  judgingStatus: "حالة التحكيم",
  lockedByJudgeAt: "تاريخ إنهاء التحكيم",
  statusOfJudgment: "حكم التحكيم",
  verdict: "حكم التحكيم",
  judgmentIds: "المحكّمون",
  judgmentsBy: "المحكّمون",
  replacedJudges: "المحكّمون المستبدلون",
  judgeProgress: "تقدم التحكيم",
  finalScore: "الدرجة النهائية",
  finalAvgScore: "المتوسط النهائي",
  // ملاحظات
  body: "نص الملاحظة",
  note: "نص الملاحظة",
  visibility: "مَن يراها",
  visibleToApplicant: "مَن يراها",
  notifyApplicant: "إشعار صاحب الطلب",
  notifyJudge: "إشعار المحكم",
  // بيانات الطلب
  scientificActivity: "النشاط العلمي",
  councilApprovedResearch: "أبحاث المجلس المعتمدة",
  councilApprovedResearchScore: "أبحاث المجلس المعتمدة",
  internationalResearchEvaluation: "تقييم الأبحاث الدولية",
  internationalResearchEvaluationScore: "تقييم الأبحاث الدولية",
  internationalResearchScore: "الأبحاث الدولية",
  researchScores: "درجات الأبحاث",
  councilApproved: "درجات أبحاث المجلس المعتمدة",
};

// أسماء بنود الدرجة (ورقة احتياطية حين لا يحمل السياق اسماً من scoreInfo).
const SCORE_LEAF_LABELS = {
  total: "الإجمالي",
  finalScore: "الدرجة النهائية",
  hindexScore: "مؤشر هيرش (H-index)",
  citationsScore: "متوسط عدد الاستشهادات",
  quartileScore: "تصنيف المجلة حسب الربع",
  researchScore: "درجة البحث",
  researcherRoleScore: "درجة دور الباحث",
  researchRoleScore: "درجة دور الباحث",
  researchTypeScore: "درجة نوع البحث",
  awardsGrantsPatents: "الجوائز والمنح وبراءات الاختراع",
  thesisSupervision: "الإشراف على الرسائل العلمية",
  administrativePositions: "المناصب الإدارية",
  administrativePositionsSub: "المناصب الإدارية",
  communityActivities: "الأنشطة المجتمعية",
  communityActivitiesSub: "الأنشطة المجتمعية",
  communityActivitySub: "الأنشطة المجتمعية",
};

const GROUP_LABELS = {
  scipScore: "النشر العلمي الدولي",
  internationalResearchEvaluationScore: "تقييم الأبحاث الدولية",
  scientificActivity: "النشاط العلمي والمجتمعي",
  communityActivity: "النشاط المجتمعي والإداري",
  communityActivities: "النشاط المجتمعي والإداري",
  councilApprovedResearchScore: "النشر العلمي الدولي",
  internationalResearchScore: "الأبحاث الدولية",
  researchScores: "درجات الأبحاث",
  councilApproved: "درجات أبحاث المجلس المعتمدة",
};

// الاسم الخام للحقل هو آخر حلّ؛ لا نُرجع أبداً «حقل غير معروف».
const auditFieldLabel = (field, options = {}) => {
  const raw = String(field ?? "").trim();
  if (!raw) return null;

  // اسم صريح من السياق (مثلاً scoreInfo.label في التقييم) له الأولوية.
  if (typeof options.label === "string" && options.label.trim()) return options.label.trim();

  if (AUDIT_FIELD_LABELS[raw]) return AUDIT_FIELD_LABELS[raw];

  if (raw.startsWith("evaluation.")) {
    let relative = raw.slice("evaluation.".length);
    if (relative.startsWith("notes.")) relative = relative.slice("notes.".length);
    const parts = relative.split(".").filter(Boolean);
    const leaf = parts[parts.length - 1] || raw;
    if (leaf === "note") return "ملاحظة صف البحث";
    if (SCORE_LEAF_LABELS[leaf]) return SCORE_LEAF_LABELS[leaf];
    const group = parts[0];
    if (SCORE_LEAF_LABELS[group]) return SCORE_LEAF_LABELS[group];
    if (GROUP_LABELS[group]) return GROUP_LABELS[group];
    return leaf;
  }

  // For nested application fields like "personalInfo.fullName", resolve the leaf key.
  if (raw.includes(".")) {
    const parts = raw.split(".").filter(Boolean);
    const leaf = parts[parts.length - 1];
    if (leaf && AUDIT_FIELD_LABELS[leaf]) {
      const parent = parts.slice(0, -1).join(".");
      const parentLabel = AUDIT_FIELD_LABELS[parent];
      return parentLabel ? `${parentLabel} - ${AUDIT_FIELD_LABELS[leaf]}` : AUDIT_FIELD_LABELS[leaf];
    }
    if (leaf && SCORE_LEAF_LABELS[leaf]) return SCORE_LEAF_LABELS[leaf];
    return leaf || raw;
  }

  return raw;
};

module.exports = { AUDIT_FIELD_LABELS, SCORE_LEAF_LABELS, GROUP_LABELS, auditFieldLabel };
