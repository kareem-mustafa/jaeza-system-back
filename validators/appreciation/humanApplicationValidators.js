// مخططات إدخال طلبات جائزة الجامعة التقديرية — العلوم الإنسانية.
// كل المنطق في المصنع المشترك (validators/appreciation/human/applicationValidators.js)،
// والفرق هنا في قاعدة التقديم الخاصة بقائمة الترجمات (عنوان + إثبات لكل ترجمة).

const { buildStatusAwareValidators } = require("./human/applicationValidators");
const { STATUS } = require("../../utils/appreciation/human/applicationStatus");

/* قائمة الترجمات: عند التقديم (pending) كل ترجمة لازم يكون ليها عنوان ومستند إثبات.
 * المسودة حرّة — نفس فلسفة الإلزام وقت التقديم في باقي الجوائز.
 * الإثبات بيوصل كملف multipart باسم <مسار العنصر>[proof]، والتحويل [proof]→pdf
 * بيحصل في الكنترولر بعد الفحص — فبنستلم مسارات العناصر اللي عليها ملف مرفوع
 * (uploadedProofPaths من uploadedProofItemPaths) ونعتبارها موثّقة. */
const PROOF_PATH_BASE = "scientificActivity.academicActivities.bookTranslations";
const requireTranslationsOnSubmit = (uploadedProofPaths) => (data, ctx) => {
  if (data.status !== STATUS.PENDING) return;
  const list = data.scientificActivity?.academicActivities?.bookTranslations || [];
  list.forEach((entry, i) => {
    if (!entry?.title || !String(entry.title).trim()) {
      ctx.addIssue({
        code: "custom",
        message: "يُرجى إدخال عنوان الكتاب المترجم عند تقديم الطلب.",
        path: ["scientificActivity", "academicActivities", "bookTranslations", i, "title"],
      });
    }
    if (!entry?.pdf && !entry?.image && !uploadedProofPaths?.has(`${PROOF_PATH_BASE}.${i}`)) {
      ctx.addIssue({
        code: "custom",
        message: "يُرجى إرفاق مستند إثبات الترجمة عند تقديم الطلب.",
        path: ["scientificActivity", "academicActivities", "bookTranslations", i, "pdf"],
      });
    }
  });
};

const buildForRole = (role) =>
  buildStatusAwareValidators({
    role,
    maxListItems: null,
  });

// تُبنى المخططات لكل طلب لأن الحالات المسموحة والانتقالات تعتمد على دور المتصل،
// ومسارات ملفات الإثبات المرفوعة تعتمد على الطلب نفسه.
const buildCreateHumanApplicationSchema = (role, uploadedProofPaths) =>
  buildForRole(role).createHumanApplicationSchema.superRefine(
    requireTranslationsOnSubmit(uploadedProofPaths),
  );
const buildUpdateHumanApplicationSchema = (role, uploadedProofPaths) =>
  buildForRole(role).updateHumanApplicationSchema.superRefine(
    requireTranslationsOnSubmit(uploadedProofPaths),
  );

const applicantBase = buildForRole("applicant");

module.exports = {
  buildCreateHumanApplicationSchema,
  buildUpdateHumanApplicationSchema,
  // توافق مع الاستخدام الحالي/الاختبارات: مخطط المتقدّم هو الافتراضي.
  createHumanApplicationSchema: buildCreateHumanApplicationSchema("applicant"),
  updateHumanApplicationSchema: buildUpdateHumanApplicationSchema("applicant"),
  assignHumanJudgersSchema: applicantBase.assignHumanJudgersSchema,
  updateHumanApplicationStatusSchema: applicantBase.updateHumanApplicationStatusSchema,
};
