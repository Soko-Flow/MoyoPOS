const { createHash, randomBytes } = require("node:crypto");
const Sentry = require("@sentry/node");
const { getPrisma } = require("../../../lib/database");
const { lookupIp } = require("../../../lib/geoip");
const logger = require("../../../lib/logger").child({ module: "mfa" });
const { AppError, NotFoundError } = require("../../../errors");
const { enqueue } = require("../../../queues");
const JOB_NAMES = require("../../../queues/jobNames");
const {
  issueChallenge,
  queueCodeEmail,
  checkChallengeCode,
  consumeChallenge,
  invalidCode,
} = require("./auth.service");
const { formatTime, formatLocation } = require("./session.service");
const totp = require("../utils/totp");
const { encryptSecret, decryptSecret } = require("../utils/secretBox");
const {
  generateRecoveryCode,
  isRecoveryCodeShape,
  hashRecoveryCode,
} = require("../utils/recoveryCodes");
const { recordEvent } = require("../../security/security.service");
const config = require("../auth.config");
const notifications = require("../../notifications/notification.service");

const APP = "AUTHENTICATOR_APP";
const EMAIL = "EMAIL_OTP";
const RECOVERY = "RECOVERY_CODE";
const ORDER = [APP, EMAIL, RECOVERY];
const EMAIL_PURPOSE = "LOGIN_MFA";
const enabledWhere = { verifiedAt: { not: null }, disabledAt: null };

const hashToken = (token) => createHash("sha256").update(token).digest("hex");

const mfaTokenInvalid = () =>
  new AppError("This sign-in has expired. Sign in again.", {
    statusCode: 401,
    code: "MFA_TOKEN_INVALID",
  });

const notEnabled = () =>
  new AppError("This two-factor method isn't turned on", {
    statusCode: 400,
    code: "MFA_METHOD_NOT_ENABLED",
  });

const alreadyEnabled = () =>
  new AppError("This two-factor method is already turned on", {
    statusCode: 409,
    code: "MFA_ALREADY_ENABLED",
  });

const suspended = () =>
  new AppError("This account is suspended", {
    statusCode: 403,
    code: "ACCOUNT_SUSPENDED",
  });

async function loadUser(db, userId) {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { id: true, name: true, email: true },
  });
  if (!user) throw new NotFoundError("User not found");
  return user;
}

async function enabledMethods(db, userId) {
  const rows = await db.userMfaMethod.findMany({
    where: { userId, ...enabledWhere },
    select: { type: true },
  });
  return rows.map((row) => row.type);
}

async function isEnabled(db, userId, type) {
  return (
    (await db.userMfaMethod.count({
      where: { userId, type, ...enabledWhere },
    })) > 0
  );
}

async function remainingRecoveryCodes(db, userId) {
  return await db.recoveryCode.count({ where: { userId, usedAt: null } });
}

async function notify(userId, action, { ip }, remaining = null) {
  try {
    const user = await loadUser(getPrisma(), userId);
    await enqueue(
      "email",
      JOB_NAMES.EMAIL.SEND,
      {
        template: "mfa-changed",
        to: user.email,
        variables: {
          name: user.name,
          action,
          remaining,
          ipAddress: ip ?? null,
          location: formatLocation(lookupIp(ip)),
          time: formatTime(new Date()),
        },
      },
      { removeOnComplete: true, removeOnFail: true },
    );
  } catch (err) {
    logger.error({ err, userId, action }, "Could not queue mfa-changed email");
    Sentry.captureException(err);
  }
  await notifications.notify("security.mfa_changed", {
    userId,
    data: { action, remaining },
  });
}

async function sendEmailCode(user) {
  const challenge = await getPrisma().$transaction((tx) =>
    issueChallenge(tx, user.id, EMAIL_PURPOSE),
  );
  if (!challenge) return false;
  await queueCodeEmail({
    userId: user.id,
    email: user.email,
    name: user.name,
    code: challenge.code,
    purpose: EMAIL_PURPOSE,
  });
  return true;
}

async function replaceRecoveryCodes(tx, userId) {
  const codes = Array.from(
    { length: config.recoveryCodeCount },
    generateRecoveryCode,
  );
  await tx.recoveryCode.deleteMany({ where: { userId } });
  await tx.recoveryCode.createMany({
    data: codes.map((code) => ({
      userId,
      codeHash: hashRecoveryCode(userId, code),
    })),
  });
  return codes;
}

async function verifyFactor(userId, method, code) {
  const prisma = getPrisma();

  if (method === RECOVERY) {
    if (!isRecoveryCodeShape(code)) throw invalidCode();
    const used = await prisma.recoveryCode.updateMany({
      where: { userId, codeHash: hashRecoveryCode(userId, code), usedAt: null },
      data: { usedAt: new Date() },
    });
    if (used.count === 0) throw invalidCode();
    return;
  }

  const row = await prisma.userMfaMethod.findFirst({
    where: { userId, type: method, ...enabledWhere },
    select: { id: true, secretCiphertext: true, lastUsedStep: true },
  });
  if (!row) throw invalidCode();

  if (method === APP) {
    const step = totp.matchCode(
      decryptSecret(row.secretCiphertext, userId),
      code,
    );
    if (
      step === null ||
      (row.lastUsedStep !== null && step <= row.lastUsedStep)
    ) {
      throw invalidCode();
    }
    const claimed = await prisma.userMfaMethod.updateMany({
      where: {
        id: row.id,
        OR: [{ lastUsedStep: null }, { lastUsedStep: { lt: step } }],
      },
      data: { lastUsedStep: step },
    });
    if (claimed.count === 0) throw invalidCode();
    return;
  }

  const challengeId = await checkChallengeCode(
    prisma,
    userId,
    EMAIL_PURPOSE,
    code,
  );
  await consumeChallenge(prisma, challengeId, new Date());
}

// verifyFactor for a step-up proof: a wrong code is recorded before it throws.
async function proveFactor(userId, { method, code }, context = {}) {
  try {
    await verifyFactor(userId, method, code);
  } catch (err) {
    if (err.code === "INVALID_CODE") {
      await recordEvent("authn_mfa_fail", {
        userId,
        context,
        metadata: { method },
      });
    }
    throw err;
  }
}

async function startMfaLogin(user, authMethod, context = {}) {
  const prisma = getPrisma();
  const methods = await enabledMethods(prisma, user.id);
  if (methods.length === 0) return null;
  if ((await remainingRecoveryCodes(prisma, user.id)) > 0)
    methods.push(RECOVERY);
  methods.sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));

  const mfaToken = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + config.mfaLoginTtlSeconds * 1000);
  await prisma.mfaLogin.create({
    data: {
      userId: user.id,
      tokenHash: hashToken(mfaToken),
      authMethod,
      expiresAt,
    },
  });

  const emailCodeSent =
    methods.includes(EMAIL) && !methods.includes(APP)
      ? await sendEmailCode(user)
      : false;

  await recordEvent("authn_mfa_challenge", {
    userId: user.id,
    context,
    metadata: { method: authMethod, methods },
  });

  return {
    mfaRequired: true,
    mfaToken,
    methods,
    emailCodeSent,
    expiresAt: expiresAt.toISOString(),
  };
}

async function findPendingLogin(db, mfaToken) {
  const login = await db.mfaLogin.findUnique({
    where: { tokenHash: hashToken(mfaToken) },
    select: {
      id: true,
      userId: true,
      authMethod: true,
      attempts: true,
      expiresAt: true,
      consumedAt: true,
    },
  });
  if (!login || login.consumedAt || login.expiresAt <= new Date()) {
    throw mfaTokenInvalid();
  }
  return login;
}

async function sendLoginEmailCode({ mfaToken }) {
  const prisma = getPrisma();
  const login = await findPendingLogin(prisma, mfaToken);
  if (!(await isEnabled(prisma, login.userId, EMAIL))) throw notEnabled();
  const user = await loadUser(prisma, login.userId);
  return { sent: await sendEmailCode(user) };
}

async function completeMfaLogin({ mfaToken, method, code }, context) {
  const prisma = getPrisma();
  const login = await findPendingLogin(prisma, mfaToken);

  const counted = await prisma.mfaLogin.updateMany({
    where: {
      id: login.id,
      consumedAt: null,
      attempts: { lt: config.otpMaxAttempts },
    },
    data: { attempts: { increment: 1 } },
  });
  if (counted.count === 0) throw mfaTokenInvalid();

  try {
    await proveFactor(login.userId, { method, code }, context);
  } catch (err) {
    if (login.attempts + 1 >= config.otpMaxAttempts) {
      await recordEvent("authn_mfa_lock", { userId: login.userId, context });
    }
    throw err;
  }

  const consumed = await prisma.mfaLogin.updateMany({
    where: { id: login.id, consumedAt: null },
    data: { consumedAt: new Date() },
  });
  if (consumed.count === 0) throw mfaTokenInvalid();

  const user = await prisma.user.findUnique({
    where: { id: login.userId },
    select: { id: true, name: true, email: true, status: true },
  });
  if (!user || user.status !== "ACTIVE") throw suspended();

  if (method !== RECOVERY) return { user, authMethod: login.authMethod };

  const remaining = await remainingRecoveryCodes(prisma, user.id);
  await recordEvent("authn_recovery_code_used", {
    userId: user.id,
    context,
    metadata: { remaining },
  });
  await notify(user.id, "code-used", context, remaining);
  return {
    user,
    authMethod: login.authMethod,
    recoveryCodesRemaining: remaining,
  };
}

async function getStatus(userId) {
  const prisma = getPrisma();
  const rows = await prisma.userMfaMethod.findMany({
    where: { userId, ...enabledWhere },
    select: { type: true, verifiedAt: true },
  });
  const view = (type) => {
    const row = rows.find((r) => r.type === type);
    return { enabled: Boolean(row), enabledAt: row?.verifiedAt ?? null };
  };
  return {
    enabled: rows.length > 0,
    authenticatorApp: view(APP),
    email: view(EMAIL),
    recoveryCodesRemaining: await remainingRecoveryCodes(prisma, userId),
  };
}

async function activateMethod(userId, type, data) {
  return await getPrisma().$transaction(async (tx) => {
    const hadMethods =
      (await tx.userMfaMethod.count({ where: { userId, ...enabledWhere } })) >
      0;
    const now = new Date();
    await tx.userMfaMethod.upsert({
      where: { userId_type: { userId, type } },
      create: { userId, type, verifiedAt: now, ...data },
      update: { verifiedAt: now, disabledAt: null, ...data },
    });
    return hadMethods ? null : await replaceRecoveryCodes(tx, userId);
  });
}

async function setupAuthenticator(userId) {
  const prisma = getPrisma();
  const user = await loadUser(prisma, userId);
  if (await isEnabled(prisma, userId, APP)) throw alreadyEnabled();

  const secret = totp.generateSecret();
  const data = {
    secretCiphertext: encryptSecret(secret, userId),
    verifiedAt: null,
    disabledAt: null,
    lastUsedStep: null,
  };
  await prisma.userMfaMethod.upsert({
    where: { userId_type: { userId, type: APP } },
    create: { userId, type: APP, ...data },
    update: data,
  });

  return {
    secret,
    otpauthUrl: totp.otpauthUrl({
      secret,
      account: user.email,
      issuer: config.mfaIssuer,
    }),
  };
}

async function enableAuthenticator(userId, { code }, context) {
  const row = await getPrisma().userMfaMethod.findUnique({
    where: { userId_type: { userId, type: APP } },
    select: { secretCiphertext: true, verifiedAt: true, disabledAt: true },
  });
  if (row?.verifiedAt && !row.disabledAt) throw alreadyEnabled();
  if (!row?.secretCiphertext) {
    throw new AppError("Start the authenticator setup first", {
      statusCode: 400,
      code: "MFA_SETUP_REQUIRED",
    });
  }

  const step = totp.matchCode(
    decryptSecret(row.secretCiphertext, userId),
    code,
  );
  if (step === null) throw invalidCode();

  const recoveryCodes = await activateMethod(userId, APP, {
    lastUsedStep: step,
  });
  logger.info({ userId }, "Authenticator app enabled");
  await recordEvent("authn_mfa_enabled", {
    userId,
    context,
    metadata: { method: APP },
  });
  await notify(userId, "app-enabled", context);
  return { enabled: true, recoveryCodes };
}

async function sendSetupEmailCode(userId) {
  const user = await loadUser(getPrisma(), userId);
  return { sent: await sendEmailCode(user) };
}

async function enableEmail(userId, { code }, context) {
  const prisma = getPrisma();
  if (await isEnabled(prisma, userId, EMAIL)) throw alreadyEnabled();

  const challengeId = await checkChallengeCode(
    prisma,
    userId,
    EMAIL_PURPOSE,
    code,
  );
  await consumeChallenge(prisma, challengeId, new Date());

  const recoveryCodes = await activateMethod(userId, EMAIL, {});
  logger.info({ userId }, "Email 2FA enabled");
  await recordEvent("authn_mfa_enabled", {
    userId,
    context,
    metadata: { method: EMAIL },
  });
  await notify(userId, "email-enabled", context);
  return { enabled: true, recoveryCodes };
}

async function disableMethod(userId, type, proof, context) {
  const prisma = getPrisma();
  if (!(await isEnabled(prisma, userId, type))) throw notEnabled();
  await proveFactor(userId, proof, context);

  const remaining = await prisma.$transaction(async (tx) => {
    await tx.userMfaMethod.updateMany({
      where: { userId, type },
      data: {
        disabledAt: new Date(),
        secretCiphertext: null,
        lastUsedStep: null,
      },
    });
    const left = await tx.userMfaMethod.count({
      where: { userId, ...enabledWhere },
    });
    if (left === 0) await tx.recoveryCode.deleteMany({ where: { userId } });
    return left;
  });

  logger.info({ userId, type, remaining }, "2FA method disabled");
  await recordEvent("authn_mfa_disabled", {
    userId,
    context,
    metadata: { method: type },
  });
  await notify(
    userId,
    type === APP ? "app-disabled" : "email-disabled",
    context,
  );
  return { enabled: remaining > 0 };
}

async function regenerateRecoveryCodes(userId, proof, context) {
  const prisma = getPrisma();
  if ((await enabledMethods(prisma, userId)).length === 0) {
    throw new AppError("Turn on two-factor authentication first", {
      statusCode: 400,
      code: "MFA_NOT_ENABLED",
    });
  }
  await proveFactor(userId, proof, context);

  const recoveryCodes = await prisma.$transaction((tx) =>
    replaceRecoveryCodes(tx, userId),
  );
  await recordEvent("authn_recovery_codes_regenerated", { userId, context });
  await notify(userId, "codes-regenerated", context);
  return { recoveryCodes };
}

async function resetAllMethods(tx, userId) {
  const { count } = await tx.userMfaMethod.updateMany({
    where: { userId, ...enabledWhere },
    data: {
      disabledAt: new Date(),
      secretCiphertext: null,
      lastUsedStep: null,
    },
  });
  await tx.recoveryCode.deleteMany({ where: { userId } });
  return count;
}

module.exports = {
  startMfaLogin,
  sendLoginEmailCode,
  completeMfaLogin,
  getStatus,
  setupAuthenticator,
  enableAuthenticator,
  sendSetupEmailCode,
  enableEmail,
  disableMethod,
  regenerateRecoveryCodes,
  proveFactor,
  verifyFactor,
  resetAllMethods,
  notifyChange: notify,
  isEnabled: (userId, type) => isEnabled(getPrisma(), userId, type),
  remainingRecoveryCodes: (userId) =>
    remainingRecoveryCodes(getPrisma(), userId),
};
