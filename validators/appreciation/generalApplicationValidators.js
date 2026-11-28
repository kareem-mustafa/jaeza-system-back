// مخططات إدخال طلبات جائزة الجامعة التقديرية — القطاع العلمي.
// كل المنطق في المصنع المشترك (validators/appreciation/general/applicationValidators.js)،
// والفرق هنا في قواعد التقديم الخاصة: إثبات موقع Scopus، وبراءات الاختراع بجهة إصدار.

const { buildStatusAwareValidators } = require("./general/applicationValidators");
const { STATUS } = require("../../utils/appreciation/general/applicationStatus");

/* قاعدة التقديم: موقع Scopus مطلوب مع مستند إثباته عند التقديم (بند أساسي في الاستمارة).
 * الإثبات بيوصل كملف multipart باسم internationalPublishing[proof]،
 * والتحويل [proof]→pdf بيحصل في الكنترولر بعد الفحص — فبنستلم مسارات العناصر اللي
 * عليها ملف مرفوع (uploadedProofPaths من uploadedProofItemPaths) ونعتبارها موثّقة. */
const requireScopusOnSubmit = (uploadedProofPaths) => (data, ctx) => {
  if (data.status !== STATUS.PENDING) return;
  const publishing = data.internationalPublishing || {};
  const hasProof =
    publishing.pdf || publishing.image || uploadedProofPaths?.has("internationalPublishing");
  if (!String(publishing.scopusUrl || "").trim()) {
    ctx.addIssue({
      code: "custom",
      message: "يُرجى إدخال رابط موقع Scopus عند تقديم الطلب.",
      path: ["internationalPublishing", "scopusUrl"],
    });
  }
  if (!hasProof) {
    ctx.addIssue({
      code: "custom",
      message: "يُرجى إرفاق مستند إثبات موقع Scopus عند تقديم الطلب.",
      path: ["internationalPublishing", "pdf"],
    });
  }
};

/* قاعدة التقديم: براءة الاختراع لازم تكون معاها الجهة الصادرة (بدونها يُستبعد البند). */
const requirePatentIssuingBodyOnSubmit = (data, ctx) => {
  if (data.status !== STATUS.PENDING) return;
  const entries = data.scientificActivity?.awardsGrantsPatents || [];
  entries.forEach((entry, i) => {
    if (entry?.kind !== "براءة اختراع") return;
    if (!String(entry?.issuingBody || "").trim()) {
      ctx.addIssue({
        code: "custom",
        message: "يُرجى إدخال اسم الجهة الصادرة لبراءة الاختراع عند تقديم الطلب.",
        path: ["scientificActivity", "awardsGrantsPatents", i, "issuingBody"],
      });
    }
  });
};

const buildForRole = (role) => buildStatusAwareValidators({ role });

// تُبنى المخططات لكل طلب لأن الحالات المسموحة والانتقالات تعتمد على دور المتصل،
// ومسارات ملفات الإثبات المرفوعة تعتمد على الطلب نفسه.
const withSubmitRules = (schemaFactory, uploadedProofPaths) =>
  schemaFactory.superRefine((data, ctx) => {
    requireScopusOnSubmit(uploadedProofPaths)(data, ctx);
    requirePatentIssuingBodyOnSubmit(data, ctx);
  });

const buildCreateAppreciationApplicationSchema = (role, uploadedProofPaths) =>
  withSubmitRules(buildForRole(role).createGeneralApplicationSchema, uploadedProofPaths);
const buildUpdateAppreciationApplicationSchema = (role, uploadedProofPaths) =>
  withSubmitRules(buildForRole(role).updateGeneralApplicationSchema, uploadedProofPaths);

const applicantBase = buildForRole("applicant");

module.exports = {
  buildCreateAppreciationApplicationSchema,
  buildUpdateAppreciationApplicationSchema,
  // توافق مع الاستخدام الحالي/الاختبارات: مخطط المتقدّم هو الافتراضي.
  createAppreciationApplicationSchema: buildCreateAppreciationApplicationSchema("applicant"),
  updateAppreciationApplicationSchema: buildUpdateAppreciationApplicationSchema("applicant"),
  assignAppreciationJudgersSchema: applicantBase.assignGeneralJudgersSchema,
  updateAppreciationApplicationStatusSchema: applicantBase.updateGeneralApplicationStatusSchema,
};
