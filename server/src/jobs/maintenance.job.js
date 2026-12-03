const { getPrisma } = require("../lib/database");
const config = require("../modules/auth/auth.config");
const logger = require("../lib/logger").child({ module: "jobs.maintenance" });
const JOB_NAMES = require("../queues/jobNames");

const DAY_MS = 24 * 60 * 60 * 1000;

async function cleanupExpiredTokens(job) {
  const prisma = getPrisma();
  const now = new Date();
  const dayAgo = new Date(now.getTime() - DAY_MS);
  const pendingCutoff = new Date(
    now.getTime() - config.pendingUserTtlDays * DAY_MS,
  );

  const challenges = await prisma.emailChallenge.deleteMany({
    where: {
      OR: [{ expiresAt: { lt: dayAgo } }, { consumedAt: { lt: dayAgo } }],
    },
  });
  await job.updateProgress(25);

  const pendingUsers = await prisma.user.deleteMany({
    where: {
      status: "PENDING_EMAIL",
      updatedAt: { lt: pendingCutoff },
      emailChallenges: { none: { createdAt: { gte: pendingCutoff } } },
    },
  });
  await job.updateProgress(50);

  const refreshTokens = await prisma.refreshToken.deleteMany({
    where: { expiresAt: { lt: dayAgo } },
  });
  const sessions = await prisma.authSession.deleteMany({
    where: { expiresAt: { lt: dayAgo } },
  });
  const revokedSessions = await prisma.authSession.deleteMany({
    where: { revokedAt: { lt: new Date(now.getTime() - 30 * DAY_MS) } },
  });
  const webauthnChallenges = await prisma.webAuthnChallenge.deleteMany({
    where: { expiresAt: { lt: now } },
  });
  const mfaLogins = await prisma.mfaLogin.deleteMany({
    where: { expiresAt: { lt: dayAgo } },
  });
  await job.updateProgress(100);

  const removed = {
    challenges: challenges.count,
    pendingUsers: pendingUsers.count,
    refreshTokens: refreshTokens.count,
    sessions: sessions.count,
    revokedSessions: revokedSessions.count,
    webauthnChallenges: webauthnChallenges.count,
    mfaLogins: mfaLogins.count,
  };
  logger.info({ jobId: job.id, ...removed }, "Expired auth data cleaned");
  return { removed };
}

module.exports = {
  handlers: { [JOB_NAMES.MAINTENANCE.CLEANUP_TOKENS]: cleanupExpiredTokens },
};
