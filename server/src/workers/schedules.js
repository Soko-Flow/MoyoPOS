const { getQueue } = require("../queues");
const JOB_NAMES = require("../queues/jobNames");

async function registerSchedules() {
  await getQueue("maintenance").upsertJobScheduler(
    "daily-token-cleanup",
    { pattern: "0 2 * * *", tz: "Africa/Kigali" },
    { name: JOB_NAMES.MAINTENANCE.CLEANUP_TOKENS, data: {} },
  );
}

module.exports = { registerSchedules };
