// حالة البحث "الفعلية": لو فيه نتيجة بعد التظلم بتتقدم على الحالة الأصلية. فيه نسخة JS ونسخة لـ MongoDB aggregation.

/* ================================================================== */
/* حالات البحث                                                          */
/* ================================================================== */

const ENTRY_STATUS = {
  PENDING: "pending",
  APPROVED: "approved",
  REJECTED: "rejected",
};

const ENTRY_STATUS_VALUES = Object.values(ENTRY_STATUS);

/* الأسماء العربية للحالات */
const ENTRY_STATUS_LABELS = {
  [ENTRY_STATUS.PENDING]: "معلّق",
  [ENTRY_STATUS.APPROVED]: "مقبول",
  [ENTRY_STATUS.REJECTED]: "مرفوض",
};

/* ================================================================== */
/* الحالة الفعلية (JS)                                                  */
/* ================================================================== */

const isNonEmptyString = (value) =>
  typeof value === "string" && value.trim() !== "";

/* الحالة الفعلية: نتيجة ما بعد التظلم لو موجودة، وإلا الحالة الأصلية */
const getEffectiveStatus = (record) => {
  if (!record) return record;
  return isNonEmptyString(record.statusAfterGrievance)
    ? record.statusAfterGrievance.trim()
    : record.status;
};

/* سبب الرفض الفعلي: سبب ما بعد التظلم لو موجود، وإلا السبب الأصلي */
const getEffectiveRejectionReason = (record) => {
  if (!record) return record;
  return isNonEmptyString(record.rejectionReasonAfterGrievance)
    ? record.rejectionReasonAfterGrievance.trim()
    : record.rejectionReason || null;
};

/* هل البحث مرفوض فعلياً؟ */
const isEffectiveRejected = (record) =>
  getEffectiveStatus(record) === ENTRY_STATUS.REJECTED;

/* هل في أي بحث مرفوض فعلياً في القائمة؟ */
const hasAnyRejectedEntry = (entries = []) => entries.some(isEffectiveRejected);

/* الاسم العربي للحالة الفعلية */
const getEffectiveStatusLabel = (record) =>
  ENTRY_STATUS_LABELS[getEffectiveStatus(record)] || getEffectiveStatus(record);

/* نسخة من الـ object مضاف عليها effectiveStatus و effectiveRejectionReason */
const withEffectiveFields = (doc) => {
  if (!doc) return doc;
  return {
    ...doc,
    effectiveStatus: getEffectiveStatus(doc),
    effectiveRejectionReason: getEffectiveRejectionReason(doc),
  };
};

/* ================================================================== */
/* الحالة الفعلية (MongoDB aggregation)                                 */
/* ================================================================== */

/* نفس منطق getEffectiveStatus لكن جوه aggregation */
const EFFECTIVE_STATUS_EXPR = {
  $cond: [
    {
      $gt: [
        {
          $strLenCP: {
            $trim: { input: { $ifNull: ["$statusAfterGrievance", ""] } },
          },
        },
        0,
      ],
    },
    { $trim: { input: "$statusAfterGrievance" } },
    "$status",
  ],
};

/* نفس منطق getEffectiveRejectionReason لكن جوه aggregation */
const EFFECTIVE_REJECTION_REASON_EXPR = {
  $cond: [
    {
      $gt: [
        {
          $strLenCP: {
            $trim: {
              input: { $ifNull: ["$rejectionReasonAfterGrievance", ""] },
            },
          },
        },
        0,
      ],
    },
    { $trim: { input: "$rejectionReasonAfterGrievance" } },
    { $ifNull: ["$rejectionReason", null] },
  ],
};

/* مرحلة $match على الحالة الفعلية */
const matchEffectiveStatusValue = (status) => ({
  $match: { $expr: { $eq: [EFFECTIVE_STATUS_EXPR, status] } },
});

/* مرحلة $group بتعدّ الأبحاث حسب الحالة الفعلية */
const groupByEffectiveStatus = () => ({
  $group: { _id: EFFECTIVE_STATUS_EXPR, count: { $sum: 1 } },
});

module.exports = {
  ENTRY_STATUS,
  ENTRY_STATUS_VALUES,
  ENTRY_STATUS_LABELS,
  getEffectiveStatus,
  getEffectiveRejectionReason,
  isEffectiveRejected,
  hasAnyRejectedEntry,
  getEffectiveStatusLabel,
  EFFECTIVE_STATUS_EXPR,
  EFFECTIVE_REJECTION_REASON_EXPR,
  matchEffectiveStatusValue,
  groupByEffectiveStatus,
  withEffectiveFields,
};