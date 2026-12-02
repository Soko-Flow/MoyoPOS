const Sentry = require("@sentry/node");
const { getPrisma } = require("../../../lib/database");
const { isUniqueViolation } = require("../../../lib/prismaErrors");
const logger = require("../../../lib/logger").child({ module: "auth" });
const { AppError } = require("../../../errors");
const { enqueue } = require("../../../queues");
const JOB_NAMES = require("../../../queues/jobNames");
const { createOtpChallenge, verifyOtp } = require("../utils/otp");
const { hashPassword } = require("../utils/password");
const config = require("../auth.config");

const PURPOSE = "EMAIL_VERIFICATION";

const REGISTER_RESPONSE = {
  message:
    "If this email can be registered, verification instructions will be sent.",
};
const RESEND_RESPONSE = {
  message:
    "If this email is waiting for verification, a new code will be sent.",
};
const VERIFIED_RESPONSE = { message: "Email verified. You can now sign in." };

const invalidCode = () =>
  new AppError("Invalid or expired code", {
    statusCode: 400,
    code: "INVALID_CODE",
  });

async function issueVerificationChallenge(tx, userId) {
  const cooldownStart = new Date(
    Date.now() - config.otpResendCooldownSeconds * 1000,
  );
  const recent = await tx.emailChallenge.findFirst({
    where: {
      userId,
      purpose: PURPOSE,
      consumedAt: null,
      createdAt: { gt: cooldownStart },
    },
    select: { id: true },
  });
  if (recent) return null;

  await tx.emailChallenge.deleteMany({
    where: { userId, purpose: PURPOSE, consumedAt: null },
  });

  const challenge = createOtpChallenge();
  await tx.emailChallenge.create({
    data: {
      id: challenge.id,
      userId,
      purpose: PURPOSE,
      verifier: challenge.verifier,
      expiresAt: challenge.expiresAt,
    },
  });
  return challenge;
}

async function queueVerificationEmail({ userId, email, name, code }) {
  try {
    await enqueue(
      "email",
      JOB_NAMES.EMAIL.SEND,
      {
        template: "auth-code",
        purpose: "REGISTER",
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
    logger.error({ err, userId }, "Could not queue verification email");
    Sentry.captureException(err);
  }
}

async function createAccount({ name, email, password }) {
  const prisma = getPrisma();

  const passwordHash = await hashPassword(password);

  let issued;
  try {
    issued = await prisma.$transaction(async (tx) => {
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

      const challenge = await issueVerificationChallenge(tx, user.id);
      return challenge && { userId: user.id, code: challenge.code };
    });
  } catch (err) {
    if (isUniqueViolation(err, "email")) return REGISTER_RESPONSE;
    throw err;
  }

  if (issued) await queueVerificationEmail({ ...issued, email, name });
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

    const challenge = await issueVerificationChallenge(tx, user.id);
    return (
      challenge && { userId: user.id, name: user.name, code: challenge.code }
    );
  });

  if (issued) await queueVerificationEmail({ ...issued, email });
  return RESEND_RESPONSE;
}

async function verifyEmail({ email, code }) {
  const prisma = getPrisma();
  const now = new Date();

  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true, status: true },
  });
  if (!user || user.status !== "PENDING_EMAIL") throw invalidCode();

  const challenge = await prisma.emailChallenge.findFirst({
    where: {
      userId: user.id,
      purpose: PURPOSE,
      consumedAt: null,
      expiresAt: { gt: now },
    },
    orderBy: { createdAt: "desc" },
    select: { id: true, verifier: true },
  });
  if (!challenge) throw invalidCode();

  // Count the attempt before checking the code. Doing it in one conditional
  // update means parallel guesses can't get past the limit.
  const counted = await prisma.emailChallenge.updateMany({
    where: {
      id: challenge.id,
      consumedAt: null,
      attempts: { lt: config.otpMaxAttempts },
    },
    data: { attempts: { increment: 1 } },
  });
  if (counted.count === 0) throw invalidCode();

  if (!verifyOtp(challenge.id, code, challenge.verifier)) throw invalidCode();

  await prisma.$transaction(async (tx) => {
    // Fails if the code was used in a parallel request or replaced by a new registration.
    const consumed = await tx.emailChallenge.updateMany({
      where: { id: challenge.id, consumedAt: null },
      data: { consumedAt: now },
    });
    if (consumed.count === 0) throw invalidCode();

    const activated = await tx.user.updateMany({
      where: { id: user.id, status: "PENDING_EMAIL" },
      data: { status: "ACTIVE", emailVerifiedAt: now },
    });
    if (activated.count === 0) throw invalidCode();
  });

  return VERIFIED_RESPONSE;
}

module.exports = { createAccount, resendVerificationCode, verifyEmail };
