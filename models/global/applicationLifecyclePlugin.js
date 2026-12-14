const {
  DRAFT_STATUS,
  SUBMITTING_STATUSES,
} = require("../../config/eligibility");
const { recordParticipation } = require("../../services/eligibilityService");

const submissionDateOf = (doc) => {
  const history = Array.isArray(doc.statusHistory) ? doc.statusHistory : [];
  for (let index = history.length - 1; index >= 0; index -= 1) {
    const entry = history[index];
    if (SUBMITTING_STATUSES.includes(entry?.to) && entry?.changedAt) {
      return new Date(entry.changedAt);
    }
  }
  return null;
};

const applicationLifecyclePlugin = (schema) => {

  schema.add({
    fourthJudgeEligible: { type: Boolean, default: false },
  });

  schema.post("save", function (doc) {

    if (doc.status && doc.status !== DRAFT_STATUS) {
      const submittedAt = submissionDateOf(doc) || doc.updatedAt || new Date();
      // المشاركة وقفل الخمس سنوات يُكتبان معًا داخل مستند applicanteligibilities.
      recordParticipation({
        applicationId: doc._id,
        userId: doc.applicantId,
        awardId: doc.awardId,
        status: doc.status,
        submittedAt,
      })
        .catch((err) => {
          try {
            require("../../utils/logger")
              .createModuleLogger("applicationLifecycle")
              .error("participation.record", {
                applicationId: String(doc._id),
                message: err?.message,
              });
          } catch (_) {

          }
        });
    }
  });
};

module.exports = { applicationLifecyclePlugin };
