const { getQueue } = require("../queues");
const JOB_NAMES = require("../queues/jobNames");

async function registerSchedules() {
  await getQueue("maintenance").upsertJobScheduler(
    "daily-token-cleanup",
    { pattern: "0 2 * * *", tz: "Africa/Kigali" },
    { name: JOB_NAMES.MAINTENANCE.CLEANUP_TOKENS, data: {} },
  );
  await getQueue("marketing").upsertJobScheduler(
    "marketing-due-campaigns",
    { pattern: "* * * * *", tz: "Africa/Kigali" },
    { name: JOB_NAMES.MARKETING.START_DUE, data: {} },
  );
  await getQueue("payments").upsertJobScheduler(
    "payments-reconcile",
    { pattern: "* * * * *", tz: "Africa/Kigali" },
    { name: JOB_NAMES.PAYMENTS.RECONCILE, data: {} },
  );
  await getQueue("payments").upsertJobScheduler(
    "payments-refresh-accounts",
    { pattern: "15 3 * * *", tz: "Africa/Kigali" },
    { name: JOB_NAMES.PAYMENTS.REFRESH_ACCOUNTS, data: {} },
  );
  await getQueue("payments").upsertJobScheduler(
    "subscriptions-tick",
    { pattern: "5 * * * *", tz: "Africa/Kigali" },
    { name: JOB_NAMES.PAYMENTS.SUBSCRIPTIONS_TICK, data: {} },
  );
}

module.exports = { registerSchedules };
