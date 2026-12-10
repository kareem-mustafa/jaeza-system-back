// أدوات مشترك: ENTRY_STATUS، ENTRY_STATUS_VALUES، ENTRY_STATUS_LABELS، getEffectiveStatus، getEffectiveRejectionReason، isEffectiveRejected، hasAnyRejectedEntry، getEffectiveStatusLabel.
const ENTRY_STATUS = {
  PENDING: "pending",
  APPROVED: "approved",
  REJECTED: "rejected",
};

const ENTRY_STATUS_VALUES = Object.values(ENTRY_STATUS);

 
const ENTRY_STATUS_LABELS = {
  [ENTRY_STATUS.PENDING]: "معلّق",
  [ENTRY_STATUS.APPROVED]: "مقبول",
  [ENTRY_STATUS.REJECTED]: "مرفوض",
};

const isNonEmptyString = (value) =>
  typeof value === "string" && value.trim() !== "";

 
const getEffectiveStatus = (record) => {
  if (!record) return record;
  return isNonEmptyString(record.statusAfterGrievance)
    ? record.statusAfterGrievance.trim()
    : record.status;
};

 
const getEffectiveRejectionReason = (record) => {
  if (!record) return record;
  return isNonEmptyString(record.rejectionReasonAfterGrievance)
    ? record.rejectionReasonAfterGrievance.trim()
    : record.rejectionReason || null;
};

 
const isEffectiveRejected = (record) =>
  getEffectiveStatus(record) === ENTRY_STATUS.REJECTED;

 
const hasAnyRejectedEntry = (entries = []) => entries.some(isEffectiveRejected);

 
const getEffectiveStatusLabel = (record) =>
  ENTRY_STATUS_LABELS[getEffectiveStatus(record)] || getEffectiveStatus(record);

 
const withEffectiveFields = (doc) => {
  if (!doc) return doc;
  return {
    ...doc,
    effectiveStatus: getEffectiveStatus(doc),
    effectiveRejectionReason: getEffectiveRejectionReason(doc),
  };
};

 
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

 
const matchEffectiveStatusValue = (status) => ({
  $match: { $expr: { $eq: [EFFECTIVE_STATUS_EXPR, status] } },
});

 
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