const Sentry = require("@sentry/node");
const { getPrisma } = require("../../../lib/database");
const { isUniqueViolation } = require("../../../lib/prismaErrors");
const logger = require("../../../lib/logger").child({ module: "auth" });
const { AppError } = require("../../../errors");
const { enqueue } = require("../../../queues");
const JOB_NAMES = require("../../../queues/jobNames");
const { createOtpChallenge, verifyOtp } = require("../utils/otp");
const { hashPassword } = require("../utils/password");
const { recordEvent } = require("../../security/security.service");
const config = require("../auth.config");
const marketing = require("../../marketing/marketing.service");

const EMAIL_PURPOSE = {
  EMAIL_VERIFICATION: "REGISTER",
  PASSWORD_RESET: "RESET_PASSWORD",
  LOGIN_MFA: "EMAIL_MFA",
  REAUTHENTICATION: "REAUTH",
};

const REGISTER_RESPONSE = {
  message:
    "If this email can be registered, verification instructions will be sent.",
};

const RESEND_RESPONSE = {
  message:
    "If this email is waiting for verification, a new code will be sent.",
};

const invalidCode = () =>
  new AppError("Invalid or expired code", {
    statusCode: 400,
    code: "INVALID_CODE",
  });

async function issueChallenge(tx, userId, purpose) {
  const cooldownStart = new Date(
    Date.now() - config.otpResendCooldownSeconds * 1000,
  );
  const recent = await tx.emailChallenge.findFirst({
    where: {
      userId,
      purpose,
      consumedAt: null,
      createdAt: { gt: cooldownStart },
    },
    select: { id: true },
  });
  if (recent) return null;

  await tx.emailChallenge.deleteMany({
    where: { userId, purpose, consumedAt: null },
  });

  const challenge = createOtpChallenge();
  await tx.emailChallenge.create({
    data: {
      id: challenge.id,
      userId,
      purpose,
      verifier: challenge.verifier,
      expiresAt: challenge.expiresAt,
    },
  });
  return challenge;
}

async function queueCodeEmail({ userId, email, name, code, purpose }) {
  try {
    await enqueue(
      "email",
      JOB_NAMES.EMAIL.SEND,
      {
        template: "auth-code",
        purpose: EMAIL_PURPOSE[purpose],
        to: email,
        variables: {
          name,
          code,
          expiresInMinutes: Math.ceil(config.otpTtlSeconds / 60),
        },
      },
      { removeOnComplete: true, removeOnFail: true },
    );
  } catch (err) {
    logger.error({ err, userId, purpose }, "Could not queue code email");
    Sentry.captureException(err);
  }
}

async function checkChallengeCode(db, userId, purpose, code) {
  const challenge = await db.emailChallenge.findFirst({
    where: {
      userId,
      purpose,
      consumedAt: null,
      expiresAt: { gt: new Date() },
    },
    orderBy: { createdAt: "desc" },
    select: { id: true, verifier: true },
  });
  if (!challenge) throw invalidCode();

  const counted = await db.emailChallenge.updateMany({
    where: {
      id: challenge.id,
      consumedAt: null,
      attempts: { lt: config.otpMaxAttempts },
    },
    data: { attempts: { increment: 1 } },
  });
  if (counted.count === 0) throw invalidCode();

  if (!verifyOtp(challenge.id, code, challenge.verifier)) throw invalidCode();
  return challenge.id;
}

async function consumeChallenge(tx, challengeId, now) {
  const consumed = await tx.emailChallenge.updateMany({
    where: { id: challengeId, consumedAt: null },
    data: { consumedAt: now },
  });
  if (consumed.count === 0) throw invalidCode();
}

async function createAccount(
  { name, email, password, marketingOptIn = false },
  context = {},
) {
  const prisma = getPrisma();

  const passwordHash = await hashPassword(password);

  let result;
  try {
    result = await prisma.$transaction(async (tx) => {
      const existing = await tx.user.findUnique({
        where: { email },
        select: { id: true, status: true },
      });
      if (existing && existing.status !== "PENDING_EMAIL") return null;

      const user = existing
        ? await tx.user.update({
            where: { id: existing.id },
            data: { name, passwordHash },
            select: { id: true },
          })
        : await tx.user.create({
            data: { name, email, passwordHash, status: "PENDING_EMAIL" },
            select: { id: true },
          });

      await marketing.setConsent(
        tx,
        {
          userId: user.id,
          email,
          subscribed: marketingOptIn,
          source: "SIGNUP",
        },
        context,
      );

      const challenge = await issueChallenge(tx, user.id, "EMAIL_VERIFICATION");
      return { userId: user.id, created: !existing, code: challenge?.code };
    });
  } catch (err) {
    if (isUniqueViolation(err, "email")) return REGISTER_RESPONSE;
    throw err;
  }

  if (result?.created) {
    await recordEvent("user_created", {
      userId: result.userId,
      context,
      metadata: { method: "PASSWORD" },
    });
  }
  if (result?.code) {
    await queueCodeEmail({
      userId: result.userId,
      code: result.code,
      email,
      name,
      purpose: "EMAIL_VERIFICATION",
    });
  }
  return REGISTER_RESPONSE;
}

async function resendVerificationCode({ email }) {
  const prisma = getPrisma();

  const issued = await prisma.$transaction(async (tx) => {
    const user = await tx.user.findUnique({
      where: { email },
      select: { id: true, name: true, status: true },
    });
    if (!user || user.status !== "PENDING_EMAIL") return null;

    const challenge = await issueChallenge(tx, user.id, "EMAIL_VERIFICATION");
    return (
      challenge && { userId: user.id, name: user.name, code: challenge.code }
    );
  });

  if (issued) {
    await queueCodeEmail({ ...issued, email, purpose: "EMAIL_VERIFICATION" });
  }
  return RESEND_RESPONSE;
}

async function verifyEmail({ email, code }, context = {}) {
  const prisma = getPrisma();
  const now = new Date();

  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true, name: true, email: true, status: true },
  });
  if (!user || user.status !== "PENDING_EMAIL") throw invalidCode();

  const challengeId = await checkChallengeCode(
    prisma,
    user.id,
    "EMAIL_VERIFICATION",
    code,
  );

  await prisma.$transaction(async (tx) => {
    await consumeChallenge(tx, challengeId, now);

    const activated = await tx.user.updateMany({
      where: { id: user.id, status: "PENDING_EMAIL" },
      data: { status: "ACTIVE", emailVerifiedAt: now },
    });
    if (activated.count === 0) throw invalidCode();
  });

  await recordEvent("user_email_verified", { userId: user.id, context });
  return { id: user.id, name: user.name, email: user.email };
}

module.exports = {
  createAccount,
  resendVerificationCode,
  verifyEmail,
  issueChallenge,
  queueCodeEmail,
  checkChallengeCode,
  consumeChallenge,
  invalidCode,
};
