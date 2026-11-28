// مخططات إدخال طلبات جائزة الجامعة التشجيعية — القطاع العلمي.
// كل المنطق في المصنع (validators/encouraging/general/applicationValidators.js)،
// والفرق هنا في قواعد التقديم الخاصة بالقطاع العلمي (براءات الاختراع).

const { buildStatusAwareValidators } = require("./general/applicationValidators");
const { STATUS } = require("../../utils/encouraging/general/applicationStatus");

const PATENT_PATHS = [
  ["scientificActivity", "awardsGrantsPatents", "isGlobal", "patents"],
];

/* براءات الاختراع تُستبعد إن لم يوجد اسم الجهة التي تم إجراء البراءة بها:
 * عند التقديم يصبح اسم الجهة إلزاميًا لأي براءة مفعّلة. المسودة حرّة. */
const requirePatentIssuingBodyOnSubmit = (data, ctx) => {
  if (data.status !== STATUS.PENDING) return;
  for (const path of PATENT_PATHS) {
    let node = data;
    for (const segment of path) node = node?.[segment];
    if (!node || node.active !== true) continue;
    const issuingBody = String(node.issuingBody ?? "").trim();
    if (issuingBody) continue;
    ctx.addIssue({
      code: "custom",
      message: "يُرجى إدخال اسم الجهة التي تم إجراء براءة الاختراع بها.",
      path: [...path, "issuingBody"],
    });
  }
};

const buildForRole = (role) =>
  buildStatusAwareValidators({ role, maxListItems: null });

const buildCreateGeneralApplicationSchema = (role) =>
  buildForRole(role).createGeneralApplicationSchema.superRefine(
    requirePatentIssuingBodyOnSubmit,
  );
const buildUpdateGeneralApplicationSchema = (role) =>
  buildForRole(role).updateGeneralApplicationSchema.superRefine(
    requirePatentIssuingBodyOnSubmit,
  );

const applicantBase = buildForRole("applicant");

module.exports = {
  buildCreateGeneralApplicationSchema,
  buildUpdateGeneralApplicationSchema,
  createGeneralApplicationSchema: buildCreateGeneralApplicationSchema("applicant"),
  updateGeneralApplicationSchema: buildUpdateGeneralApplicationSchema("applicant"),
  assignGeneralJudgersSchema: applicantBase.assignGeneralJudgersSchema,
  updateGeneralApplicationStatusSchema: applicantBase.updateGeneralApplicationStatusSchema,
};
