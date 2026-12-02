const { getPrisma } = require("../../../lib/database");
const { enqueue } = require("../../../queues");
const JOB_NAMES = require("../../../queues/jobNames");
const { createOtpChallenge } = require("../utils/otp");
const { hashPassword } = require("../utils/password");
const config = require("../auth.config");

const GENERIC_RESPONSE = {
  message:
    "If this email can be registered, verification instructions will be sent.",
};

function isEmailUniqueError(err) {
  if (err?.code !== "P2002") return false;

  const target = err.meta?.target;
  return Array.isArray(target)
    ? target.includes("email")
    : String(target ?? "").includes("email");
}

async function createAccount({ name, email, password }) {
  const prisma = getPrisma();
  const normalizedEmail = email.trim().toLowerCase();
  const normalizedName = name.trim();

  const existingUser = await prisma.user.findUnique({
    where: { email: normalizedEmail },
    select: { id: true },
  });

  if (existingUser) return GENERIC_RESPONSE;

  const passwordHash = await hashPassword(password);
  const challenge = createOtpChallenge();

  try {
    await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          name: normalizedName,
          email: normalizedEmail,
          passwordHash,
          status: "PENDING_EMAIL",
        },
        select: { id: true },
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
    });
  } catch (err) {
    if (isEmailUniqueError(err)) return GENERIC_RESPONSE;
    throw err;
  }

  await enqueue(
    "email",
    JOB_NAMES.EMAIL.SEND,
    {
      template: "auth-code",
      purpose: "REGISTER",
      to: normalizedEmail,
      variables: {
        name: normalizedName,
        code: challenge.code,
        expiresInMinutes: Math.ceil(config.otpTtlSeconds / 60),
      },
    },
    {
      removeOnComplete: true,
      removeOnFail: true,
    },
  );

  return GENERIC_RESPONSE;
}

module.exports = { createAccount };
