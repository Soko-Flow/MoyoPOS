const Sentry = require("@sentry/node");
const { getPrisma } = require("../../../lib/database");
const { isUniqueViolation } = require("../../../lib/prismaErrors");
const logger = require("../../../lib/logger").child({ module: "auth" });
const { enqueue } = require("../../../queues");
const JOB_NAMES = require("../../../queues/jobNames");
const { createOtpChallenge } = require("../utils/otp");
const { hashPassword } = require("../utils/password");
const config = require("../auth.config");

const GENERIC_RESPONSE = {
  message:
    "If this email can be registered, verification instructions will be sent.",
};

async function createAccount({ name, email, password }) {
  const prisma = getPrisma();

  const passwordHash = await hashPassword(password);
  const challenge = createOtpChallenge();

  let userId;
  try {
    userId = await prisma.$transaction(async (tx) => {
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

      await tx.emailChallenge.deleteMany({
        where: {
          userId: user.id,
          purpose: "EMAIL_VERIFICATION",
          consumedAt: null,
        },
      });
      await tx.emailChallenge.create({
        data: {
          id: challenge.id,
          userId: user.id,
          purpose: "EMAIL_VERIFICATION",
          verifier: challenge.verifier,
          expiresAt: challenge.expiresAt,
        },
      });

      return user.id;
    });
  } catch (err) {
    if (isUniqueViolation(err, "email")) return GENERIC_RESPONSE;
    throw err;
  }

  if (!userId) return GENERIC_RESPONSE;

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
          code: challenge.code,
          expiresInMinutes: Math.ceil(config.otpTtlSeconds / 60),
        },
      },
      { removeOnComplete: true, removeOnFail: true },
    );
  } catch (err) {
    logger.error({ err, userId }, "Could not queue verification email");
    Sentry.captureException(err);
  }

  return GENERIC_RESPONSE;
}

module.exports = { createAccount };
