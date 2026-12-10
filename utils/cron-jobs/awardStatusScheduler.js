// أدوات مشترك: دوال مساعدة.
const cron = require("node-cron");
const Award = require("../../models/global/Award");
const { AWARD_STATUS } = require("../awardStatus");

 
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

 
const DEFAULT_CRON = "0 * * * *";

const startAwardScheduler = () => {
  const pattern = process.env.AWARD_SYNC_CRON || DEFAULT_CRON;
  if (!cron.validate(pattern)) {
    console.error(`awardStatusScheduler: AWARD_SYNC_CRON غير صالح (${pattern}) — استخدام الافتراضي ${DEFAULT_CRON}`);
  }
  cron.schedule(cron.validate(pattern) ? pattern : DEFAULT_CRON, () => {
    syncAwardStatuses().catch((error) =>
      console.error("awardStatusScheduler syncAwardStatuses:", error?.message),
    );
  });
};

module.exports = { syncAwardStatuses, startAwardScheduler };