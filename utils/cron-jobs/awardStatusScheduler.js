const cron = require("node-cron");
const Award = require("../../models/global/Award");

const syncAwardStatuses = async () => {
  const now = new Date();

  await Award.updateMany(
    { status: "draft", startDate: { $lte: now }, isActive: true },
    { $set: { status: "open" } },
  );

  await Award.updateMany(
    { status: "open", endDate: { $lte: now }, isActive: true },
    { $set: { status: "closed" } },
  );
};

const startAwardScheduler = () => {
  cron.schedule("0 */12 * * *", () => {
    syncAwardStatuses().catch(() => {});
  });
};

module.exports = { syncAwardStatuses, startAwardScheduler };
