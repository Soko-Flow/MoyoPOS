const Sentry = require("@sentry/node");
const { getPrisma } = require("../../../lib/database");
const { lookupIp } = require("../../../lib/geoip");
const logger = require("../../../lib/logger").child({ module: "password" });
const { AppError, UnauthorizedError } = require("../../../errors");
const { enqueue } = require("../../../queues");
const JOB_NAMES = require("../../../queues/jobNames");
const {
  checkPassword,
  hashPassword,
  verifyPassword,
} = require("../utils/password");
const {
  issueChallenge,
  queueCodeEmail,
  checkChallengeCode,
  consumeChallenge,
  invalidCode,
} = require("./auth.service");
const {
  revokeSessions,
  formatTime,
  formatLocation,
} = require("./session.service");
const { recordEvent } = require("../../security/security.service");
const notifications = require("../../notifications/notification.service");

const PURPOSE = "PASSWORD_RESET";

const FORGOT_RESPONSE = {
  message: "If an account exists for this email, a reset code will be sent.",
};
const RESET_RESPONSE = {
  message: "Password updated. Sign in with your new password.",
};

async function queuePasswordChangedEmail(user, action, { ip }, now) {
  try {
    await enqueue(
      "email",
      JOB_NAMES.EMAIL.SEND,
      {
        template: "password-changed",
        to: user.email,
        variables: {
          name: user.name,
          action,
          ipAddress: ip ?? null,
          location: formatLocation(lookupIp(ip)),
          time: formatTime(now),
        },
      },
      { removeOnComplete: true, removeOnFail: true },
    );
  } catch (err) {
    logger.error(
      { err, userId: user.id },
      "Could not queue password-changed email",
    );
    Sentry.captureException(err);
  }
  await notifications.notify("security.password_changed", {
    userId: user.id,
    data: { action },
  });
}

async function requestPasswordReset({ email }, context = {}) {
  const prisma = getPrisma();

  const issued = await prisma.$transaction(async (tx) => {
    const user = await tx.user.findUnique({
      where: { email },
      select: { id: true, name: true, status: true },
    });
    if (!user || user.status !== "ACTIVE") return null;

    const challenge = await issueChallenge(tx, user.id, PURPOSE);
    return (
      challenge && { userId: user.id, name: user.name, code: challenge.code }
    );
  });

  if (issued) {
    await queueCodeEmail({ ...issued, email, purpose: PURPOSE });
    await recordEvent("authn_password_reset_request", {
      userId: issued.userId,
      context,
    });
  }
  return FORGOT_RESPONSE;
}

async function resetPassword({ email, code, newPassword }, context) {
  const prisma = getPrisma();

  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true, name: true, email: true, status: true },
  });
  if (!user || user.status !== "ACTIVE") throw invalidCode();

  const challengeId = await checkChallengeCode(prisma, user.id, PURPOSE, code);
  const passwordHash = await hashPassword(newPassword);
  const now = new Date();

  const revoked = await prisma.$transaction(async (tx) => {
    await consumeChallenge(tx, challengeId, now);
    await tx.user.update({ where: { id: user.id }, data: { passwordHash } });
    return revokeSessions(tx, { userId: user.id }, "PASSWORD_RESET");
  });

  await queuePasswordChangedEmail(user, "reset", context, now);
  await recordEvent("authn_password_reset", {
    userId: user.id,
    context,
    metadata: { revokedSessions: revoked },
  });
  logger.info({ userId: user.id, revokedSessions: revoked }, "Password reset");

  return RESET_RESPONSE;
}

async function changePassword(
  { currentPassword, newPassword },
  { id: userId, sessionId },
  context,
) {
  const prisma = getPrisma();

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, name: true, email: true, passwordHash: true },
  });
  if (!user) throw new UnauthorizedError();

  if (!(await checkPassword(currentPassword, user.passwordHash))) {
    await recordEvent("authn_password_change_fail", { userId, context });
    throw new AppError("Current password is incorrect", {
      statusCode: 400,
      code: "INVALID_PASSWORD",
    });
  }
  if (await verifyPassword(newPassword, user.passwordHash)) {
    throw new AppError("Choose a different password", {
      statusCode: 400,
      code: "PASSWORD_UNCHANGED",
    });
  }

  const passwordHash = await hashPassword(newPassword);
  const now = new Date();

  const revoked = await prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id: user.id }, data: { passwordHash } });
    await tx.emailChallenge.deleteMany({
      where: { userId: user.id, purpose: PURPOSE, consumedAt: null },
    });
    return revokeSessions(
      tx,
      { userId: user.id, id: { not: sessionId } },
      "PASSWORD_CHANGED",
    );
  });

  await queuePasswordChangedEmail(user, "changed", context, now);
  await recordEvent("authn_password_change", {
    userId: user.id,
    context,
    metadata: { revokedSessions: revoked },
  });
  logger.info(
    { userId: user.id, revokedSessions: revoked },
    "Password changed",
  );

  return {
    message: "Password updated. Your other devices were signed out.",
    revokedSessions: revoked,
  };
}

module.exports = { requestPasswordReset, resetPassword, changePassword };
