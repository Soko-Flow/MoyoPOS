const logger = require("../lib/logger").child({ module: "jobs.maintenance" });
const JOB_NAMES = require("../queues/jobNames");

async function cleanupExpiredTokens(job) {
  // TODO: delete expired refresh tokens and password-reset tokens
  await job.updateProgress(100);
  logger.info({ jobId: job.id }, "Expired tokens cleaned (stub)");
  return { removed: 0 };
}

module.exports = {
  handlers: { [JOB_NAMES.MAINTENANCE.CLEANUP_TOKENS]: cleanupExpiredTokens },
};
