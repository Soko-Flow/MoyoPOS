const { getPrisma } = require("../../../lib/database");
const logger = require("../../../lib/logger").child({ module: "reauth" });
const { AppError, NotFoundError } = require("../../../errors");
const { checkPassword } = require("../utils/password");
const {
  issueChallenge,
  queueCodeEmail,
  checkChallengeCode,
  consumeChallenge,
} = require("./auth.service");
const mfaService = require("./mfa.service");
const passkeyService = require("./passkey.service");
const { recordEvent } = require("../../security/security.service");
const config = require("../auth.config");

const PURPOSE = "REAUTHENTICATION";
const STEP_UP = ["PASSKEY", "AUTHENTICATOR_APP", "RECOVERY_CODE"];

const invalidPassword = () =>
  new AppError("Password is incorrect", {
    statusCode: 400,
    code: "INVALID_PASSWORD",
  });

async function availableMethods(userId) {
  const prisma = getPrisma();
  const [user, passkeys, app, recoveryCodes] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: { passwordHash: true },
    }),
    prisma.passkey.count({ where: { userId } }),
    mfaService.isEnabled(userId, "AUTHENTICATOR_APP"),
    mfaService.remainingRecoveryCodes(userId),
  ]);

  const methods = [];
  if (passkeys > 0) methods.push("PASSKEY");
  if (app) methods.push("AUTHENTICATOR_APP");
  if (user?.passwordHash) methods.push("PASSWORD");
  methods.push("EMAIL_OTP");
  if (recoveryCodes > 0) methods.push("RECOVERY_CODE");
  return methods;
}

async function sendEmailCode(userId) {
  const prisma = getPrisma();
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, name: true, email: true },
  });
  if (!user) throw new NotFoundError("User not found");

  const challenge = await prisma.$transaction((tx) =>
    issueChallenge(tx, user.id, PURPOSE),
  );
  if (challenge) {
    await queueCodeEmail({
      userId: user.id,
      email: user.email,
      name: user.name,
      code: challenge.code,
      purpose: PURPOSE,
    });
  }
  return { sent: Boolean(challenge) };
}

const startPasskey = (userId) => passkeyService.startReauthentication(userId);

async function verify(userId, body) {
  const prisma = getPrisma();
  switch (body.method) {
    case "PASSWORD": {
      const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { passwordHash: true },
      });
      if (!(await checkPassword(body.password, user?.passwordHash))) {
        throw invalidPassword();
      }
      return;
    }
    case "PASSKEY":
      return await passkeyService.finishReauthentication(userId, body);
    case "EMAIL_OTP": {
      const challengeId = await checkChallengeCode(
        prisma,
        userId,
        PURPOSE,
        body.code,
      );
      await consumeChallenge(prisma, challengeId, new Date());
      return;
    }
    default:
      return await mfaService.verifyFactor(userId, body.method, body.code);
  }
}

async function reauthenticate({ id: userId, sessionId }, body, context) {
  const { method } = body;
  try {
    await verify(userId, body);
  } catch (err) {
    if (err.statusCode === 400) {
      await recordEvent("reauth_fail", {
        userId,
        context,
        metadata: { method },
      });
    }
    throw err;
  }

  const now = new Date();
  await getPrisma().authSession.update({
    where: { id: sessionId },
    data: {
      authenticatedAt: now,
      ...(STEP_UP.includes(method) && { mfaVerifiedAt: now }),
    },
  });
  await recordEvent("reauth_success", {
    userId,
    context,
    metadata: { method },
  });
  logger.info({ userId, sessionId, method }, "User re-authenticated");

  return {
    authenticatedAt: now.toISOString(),
    expiresAt: new Date(
      now.getTime() + config.reauthMaxAgeSeconds * 1000,
    ).toISOString(),
  };
}

module.exports = {
  availableMethods,
  sendEmailCode,
  startPasskey,
  reauthenticate,
};
