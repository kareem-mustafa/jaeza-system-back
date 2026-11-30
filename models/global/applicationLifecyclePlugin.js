/**
 * سلوك دورة حياة طلب الجائزة — مشترك بين الجوائز الست.
 *
 * يُضاف لكل موديل طلب بجوار تعريفه:
 *   applicationLifecyclePlugin(schema, { evaluationModel });
 *
 * المسؤوليات:
 *  1) إضافة حقول المحكم الرابع بقيم افتراضية آمنة للبيانات القديمة.
 *  2) تسجيل المشاركة عند الإرسال النهائي (Idempotent).
 *  3) تحديث علامة أهلية المحكم الرابع بعد أي حفظ (تعيين/إنهاء/استبدال).
 */

const mongoose = require("mongoose");
const {
  DRAFT_STATUS,
  SUBMITTING_STATUSES,
} = require("../../config/eligibility");
const {
  FOURTH_ARBITRATOR_STATUS,
  FOURTH_ARBITRATOR_STATUS_VALUES,
} = require("../../config/arbitration");
const { recordParticipation } = require("../../services/eligibilityService");
const {
  refreshFourthArbitratorEligible,
} = require("../../services/fourthArbitratorService");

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

const applicationLifecyclePlugin = (schema, { evaluationModel = null } = {}) => {
  schema.add({
    fourthArbitrator: {
      judgeId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
      status: {
        type: String,
        enum: FOURTH_ARBITRATOR_STATUS_VALUES,
        default: FOURTH_ARBITRATOR_STATUS.DISABLED,
      },
      assignedAt: { type: Date, default: null },
      activatedAt: { type: Date, default: null },
      activatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
      reason: { type: String, default: null },
    },
    fourthArbitratorEligible: { type: Boolean, default: false },
    fourthArbitratorEligibleAt: { type: Date, default: null },
  });

  schema.index({ "fourthArbitrator.judgeId": 1 });

  // لا يُفقد المحكم الرابع عند إعادة تعيين المحكّمين الأساسيين.
  // Mongoose 9: لا يوجد callback — الخطّاف متزامن ولا يستدعي next.
  schema.pre("save", function () {
    const fourth = this.fourthArbitrator;
    const fourthId = fourth?.judgeId ? String(fourth.judgeId) : null;
    if (fourthId && fourth.status === FOURTH_ARBITRATOR_STATUS.ACTIVE) {
      const ids = (this.judgmentIds || []).map(String);
      if (!ids.includes(fourthId)) {
        this.judgmentIds = [...(this.judgmentIds || []), fourth.judgeId];
      }
      const progress = this.judgeProgress || [];
      const hasProgress = progress.some((entry) => String(entry?.judgeId) === fourthId);
      if (!hasProgress) {
        this.judgeProgress = [
          ...progress,
          {
            judgeId: fourth.judgeId,
            slot: "fourth",
            status: "not_started",
            startedAt: null,
            finishedAt: null,
          },
        ];
      }
    }
  });

  schema.post("save", function (doc) {
    const model = doc.constructor;

    // 1) تسجيل المشاركة — لا يُنشئ شيئًا للمسودة
    if (doc.status && doc.status !== DRAFT_STATUS) {
      const submittedAt = submissionDateOf(doc) || doc.updatedAt || new Date();
      recordParticipation({
        applicationId: doc._id,
        userId: doc.applicantId,
        awardId: doc.awardId,
        status: doc.status,
        submittedAt,
      }).catch((err) => {
        try {
          require("../../utils/logger")
            .createModuleLogger("applicationLifecycle")
            .error("participation.record", {
              applicationId: String(doc._id),
              message: err?.message,
            });
        } catch (_) {
          /* لا نُفشل الحفظ بسبب التسجيل */
        }
      });
    }

    // 2) أهلية المحكم الرابع (تعيين/إنهاء/استبدال)
    refreshFourthArbitratorEligible(doc, { Evaluation: evaluationModel }).catch((err) => {
      try {
        require("../../utils/logger")
          .createModuleLogger("applicationLifecycle")
          .error("fourthArbitrator.refresh", {
            applicationId: String(doc._id),
            message: err?.message,
          });
      } catch (_) {
        /* لا نُفشل الحفظ بسبب العلامة */
      }
    });

    void model;
  });
};

module.exports = { applicationLifecyclePlugin, submissionDateOf };
