const cron = require("node-cron");
const Award = require("../../models/global/Award");
const { AWARD_STATUS } = require("../awardStatus");

/*
 * نقل الجائزة للحالة التالية تلقائيًا حسب التاريخ:
 *   draft → open (لما ييجي موعد البداية)
 *   open  → closed (لما يعدي موعد النهاية)
 *
 * بنحترم نفس قواعد التعديل اليدوي (updateAwardStatus):
 *   - بنسجّل كل انتقال في statusHistory (from/to/changedAt).
 *   - الفلتر بيطابق الحالة الحالية بالظبط، فمش بنلمس جوائز في
 *     grievance/finished ولا بنسجّل انتقالات مكررة للي اتعدّل يدويًا.
 */
const syncAwardStatuses = async () => {
  const now = new Date();

  await Award.updateMany(
    { status: AWARD_STATUS.DRAFT, startDate: { $lte: now }, isActive: true },
    {
      $set: { status: AWARD_STATUS.OPEN },
      $push: {
        statusHistory: {
          from: AWARD_STATUS.DRAFT,
          to: AWARD_STATUS.OPEN,
          changedAt: now,
        },
      },
    },
  );

  await Award.updateMany(
    { status: AWARD_STATUS.OPEN, endDate: { $lte: now }, isActive: true },
    {
      $set: { status: AWARD_STATUS.CLOSED },
      $push: {
        statusHistory: {
          from: AWARD_STATUS.OPEN,
          to: AWARD_STATUS.CLOSED,
          changedAt: now,
        },
      },
    },
  );
};

const startAwardScheduler = () => {
  cron.schedule("0 */12 * * *", () => {
    syncAwardStatuses().catch((error) =>
      console.error("awardStatusScheduler syncAwardStatuses:", error?.message),
    );
  });
};

module.exports = { syncAwardStatuses, startAwardScheduler };