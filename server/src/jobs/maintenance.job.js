const Sentry = require("@sentry/node");
const { getPrisma } = require("../lib/database");
const config = require("../modules/auth/auth.config");
const { verifyChain } = require("../modules/security/security.service");
const logger = require("../lib/logger").child({ module: "jobs.maintenance" });
const JOB_NAMES = require("../queues/jobNames");
const {
  deleteOld: deleteOldNotifications,
} = require("../modules/notifications/notification.service");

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
  const actionApprovals = await prisma.actionApproval.deleteMany({
    where: { expiresAt: { lt: dayAgo } },
  });
  const monthAgo = new Date(now.getTime() - 30 * DAY_MS);
  const invitations = await prisma.companyInvitation.deleteMany({
    where: {
      OR: [
        { status: { not: "PENDING" }, updatedAt: { lt: monthAgo } },
        { expiresAt: { lt: monthAgo } },
      ],
    },
  });
  await job.updateProgress(75);

  const securityEvents = await prisma.securityEvent.deleteMany({
    where: {
      occurredAt: {
        lt: new Date(
          now.getTime() - config.securityEventRetentionDays * DAY_MS,
        ),
      },
    },
  });
  await job.updateProgress(100);

  const notifications = await deleteOldNotifications(now);

  const removed = {
    challenges: challenges.count,
    pendingUsers: pendingUsers.count,
    refreshTokens: refreshTokens.count,
    sessions: sessions.count,
    revokedSessions: revokedSessions.count,
    webauthnChallenges: webauthnChallenges.count,
    mfaLogins: mfaLogins.count,
    actionApprovals: actionApprovals.count,
    invitations: invitations.count,
    securityEvents: securityEvents.count,
    notifications,
  };
  logger.info({ jobId: job.id, ...removed }, "Expired auth data cleaned");

  const securityLog = await checkSecurityLog(job);
  return { removed, securityLog };
}

async function checkSecurityLog(job) {
  const result = await verifyChain();
  if (result.valid) {
    logger.info(
      { jobId: job.id, security: true, chain: result },
      "Security log chain verified",
    );
  } else {
    logger.error(
      { jobId: job.id, security: true, chain: result },
      "Security log chain is broken",
    );
    Sentry.captureMessage("Security log chain is broken", {
      level: "fatal",
      extra: result,
    });
  }
  return result;
}

module.exports = {
  handlers: { [JOB_NAMES.MAINTENANCE.CLEANUP_TOKENS]: cleanupExpiredTokens },
};
