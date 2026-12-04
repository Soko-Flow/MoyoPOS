const { randomBytes } = require("node:crypto");
const Sentry = require("@sentry/node");
const { getPrisma } = require("../../../lib/database");
const { lookupIp } = require("../../../lib/geoip");
const webauthn = require("../../../lib/webauthn");
const { isUniqueViolation } = require("../../../lib/prismaErrors");
const logger = require("../../../lib/logger").child({ module: "passkeys" });
const { AppError, NotFoundError } = require("../../../errors");
const { enqueue } = require("../../../queues");
const JOB_NAMES = require("../../../queues/jobNames");
const { formatTime, formatLocation } = require("./session.service");
const { recordEvent } = require("../../security/security.service");
const config = require("../auth.config");
const notifications = require("../../notifications/notification.service");
const {
  lockUser,
  ensureAnotherSignInMethod,
} = require("../utils/signInMethods");

const noPasskeys = () =>
  new AppError("Add a passkey first", {
    statusCode: 400,
    code: "PASSKEY_NOT_FOUND",
  });

const passkeySelect = {
  id: true,
  deviceName: true,
  deviceType: true,
  backedUp: true,
  createdAt: true,
  lastUsedAt: true,
};

const toPasskey = (p) => ({
  id: p.id,
  name: p.deviceName,
  deviceType: p.deviceType,
  synced: p.backedUp,
  createdAt: p.createdAt,
  lastUsedAt: p.lastUsedAt,
});

async function saveChallenge(purpose, challenge, userId = null) {
  const { id } = await getPrisma().webAuthnChallenge.create({
    data: {
      purpose,
      challenge,
      userId,
      expiresAt: new Date(
        Date.now() + config.passkeyChallengeTtlSeconds * 1000,
      ),
    },
    select: { id: true },
  });
  return id;
}

async function takeChallenge(id, purpose, userId = null) {
  const prisma = getPrisma();
  const row = await prisma.webAuthnChallenge.findUnique({
    where: { id },
    select: { challenge: true, purpose: true, userId: true, expiresAt: true },
  });
  if (!row) return null;

  const { count } = await prisma.webAuthnChallenge.deleteMany({
    where: { id },
  });
  if (
    count === 0 ||
    row.purpose !== purpose ||
    row.userId !== userId ||
    row.expiresAt <= new Date()
  ) {
    return null;
  }
  return row.challenge;
}

async function ensureWebauthnUserId(prisma, user) {
  if (user.webauthnUserId) return user.webauthnUserId;

  const id = randomBytes(32).toString("base64url");
  const { count } = await prisma.user.updateMany({
    where: { id: user.id, webauthnUserId: null },
    data: { webauthnUserId: id },
  });
  if (count === 1) return id;

  const fresh = await prisma.user.findUnique({
    where: { id: user.id },
    select: { webauthnUserId: true },
  });
  return fresh.webauthnUserId;
}

async function queuePasskeyEmail(user, action, passkeyName, { ip }, now) {
  try {
    await enqueue(
      "email",
      JOB_NAMES.EMAIL.SEND,
      {
        template: "passkey-changed",
        to: user.email,
        variables: {
          name: user.name,
          action,
          passkeyName: passkeyName ?? "Passkey",
          ipAddress: ip ?? null,
          location: formatLocation(lookupIp(ip)),
          time: formatTime(now),
        },
      },
      { removeOnComplete: true, removeOnFail: true },
    );
  } catch (err) {
    logger.error({ err, userId: user.id }, "Could not queue passkey email");
    Sentry.captureException(err);
  }
  await notifications.notify(
    action === "added" ? "security.passkey_added" : "security.passkey_removed",
    { userId: user.id, data: { name: passkeyName ?? "Passkey" } },
  );
}

async function startRegistration(userId) {
  const prisma = getPrisma();
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      name: true,
      email: true,
      webauthnUserId: true,
      passkeys: { select: { credentialId: true, transports: true } },
    },
  });
  if (!user) throw new NotFoundError("User not found");
  if (user.passkeys.length >= config.maxPasskeys) {
    throw new AppError(
      `You can have at most ${config.maxPasskeys} passkeys. Remove one first.`,
      { statusCode: 409, code: "PASSKEY_LIMIT" },
    );
  }

  const webauthnUserId = await ensureWebauthnUserId(prisma, user);
  const options = await webauthn.registrationOptions({
    email: user.email,
    name: user.name,
    webauthnUserId,
    exclude: user.passkeys,
  });
  const challengeId = await saveChallenge(
    "REGISTRATION",
    options.challenge,
    user.id,
  );
  return { challengeId, options };
}

async function finishRegistration(
  { challengeId, response, name },
  userId,
  context,
) {
  const prisma = getPrisma();
  const expected = await takeChallenge(challengeId, "REGISTRATION", userId);
  if (!expected) throw webauthn.registrationFailed();

  const credential = await webauthn.verifyRegistration(response, expected);
  const now = new Date();

  let passkey;
  try {
    passkey = await prisma.passkey.create({
      data: {
        userId,
        credentialId: credential.credentialId,
        publicKey: credential.publicKey,
        counter: BigInt(credential.counter),
        transports: credential.transports,
        deviceName: name ?? "Passkey",
        deviceType: credential.deviceType,
        backedUp: credential.backedUp,
        aaguid: credential.aaguid,
      },
      select: passkeySelect,
    });
  } catch (err) {
    if (isUniqueViolation(err, "credentialId")) {
      throw new AppError("This passkey is already added to an account", {
        statusCode: 409,
        code: "PASSKEY_EXISTS",
      });
    }
    throw err;
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, name: true, email: true },
  });
  logger.info({ userId, passkeyId: passkey.id }, "Passkey added");
  await recordEvent("authn_passkey_added", {
    userId,
    context,
    target: { type: "passkey", id: passkey.id },
    metadata: { name: passkey.deviceName },
  });
  await queuePasskeyEmail(user, "added", passkey.deviceName, context, now);
  return toPasskey(passkey);
}

async function listPasskeys(userId) {
  const passkeys = await getPrisma().passkey.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    select: passkeySelect,
  });
  return passkeys.map(toPasskey);
}

async function deletePasskey(userId, passkeyId, context) {
  const passkey = await getPrisma().$transaction(async (tx) => {
    await lockUser(tx, userId);
    const found = await tx.passkey.findFirst({
      where: { id: passkeyId, userId },
      select: {
        id: true,
        deviceName: true,
        user: { select: { id: true, name: true, email: true } },
      },
    });
    if (!found) throw new NotFoundError("Passkey not found");
    await ensureAnotherSignInMethod(tx, userId, { passkeyId: found.id });
    await tx.passkey.deleteMany({ where: { id: found.id, userId } });
    return found;
  });
  logger.info({ userId, passkeyId }, "Passkey removed");
  await recordEvent("authn_passkey_removed", {
    userId,
    context,
    target: { type: "passkey", id: passkey.id },
    metadata: { name: passkey.deviceName },
  });
  await queuePasskeyEmail(
    passkey.user,
    "removed",
    passkey.deviceName,
    context,
    new Date(),
  );
}

async function startLogin() {
  const options = await webauthn.authenticationOptions();
  const challengeId = await saveChallenge("AUTHENTICATION", options.challenge);
  return { challengeId, options };
}

async function finishLogin({ challengeId, response }, context = {}) {
  const prisma = getPrisma();
  const failed = async (userId) => {
    await recordEvent("authn_login_fail", {
      userId,
      context,
      metadata: { method: "PASSKEY", reason: "PASSKEY_AUTH_FAILED" },
    });
    return webauthn.authenticationFailed();
  };

  const expected = await takeChallenge(challengeId, "AUTHENTICATION");
  if (!expected) throw await failed();

  const passkey = await prisma.passkey.findUnique({
    where: { credentialId: response.id },
    select: {
      id: true,
      credentialId: true,
      publicKey: true,
      counter: true,
      transports: true,
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          status: true,
          webauthnUserId: true,
        },
      },
    },
  });
  const userHandle = response.response.userHandle;
  if (!passkey) throw await failed();
  if (userHandle && userHandle !== passkey.user.webauthnUserId) {
    throw await failed(passkey.user.id);
  }

  let verified;
  try {
    verified = await webauthn.verifyAuthentication(response, expected, passkey);
  } catch (err) {
    if (err.code === "PASSKEY_AUTH_FAILED") throw await failed(passkey.user.id);
    throw err;
  }
  const { newCounter, backedUp } = verified;

  const { id, name, email, status } = passkey.user;
  if (status !== "ACTIVE") {
    await recordEvent("authn_login_blocked", {
      userId: id,
      context,
      metadata: { method: "PASSKEY", reason: "ACCOUNT_SUSPENDED" },
    });
    throw new AppError("This account is suspended", {
      statusCode: 403,
      code: "ACCOUNT_SUSPENDED",
    });
  }

  await prisma.passkey.update({
    where: { id: passkey.id },
    data: { counter: BigInt(newCounter), backedUp, lastUsedAt: new Date() },
  });
  return { id, name, email, status };
}

async function userAuthenticationOptions(userId) {
  const passkeys = await getPrisma().passkey.findMany({
    where: { userId },
    select: { credentialId: true, transports: true },
  });
  if (passkeys.length === 0) throw noPasskeys();
  return await webauthn.authenticationOptions({ allow: passkeys });
}

async function verifyUserPasskey(userId, response, expectedChallenge) {
  const prisma = getPrisma();
  const passkey = await prisma.passkey.findUnique({
    where: { credentialId: response.id },
    select: {
      id: true,
      userId: true,
      credentialId: true,
      publicKey: true,
      counter: true,
      transports: true,
    },
  });
  if (!passkey || passkey.userId !== userId) {
    throw webauthn.verificationFailed();
  }

  let verified;
  try {
    verified = await webauthn.verifyAuthentication(
      response,
      expectedChallenge,
      passkey,
    );
  } catch (err) {
    if (err.code === "PASSKEY_AUTH_FAILED") throw webauthn.verificationFailed();
    throw err;
  }

  await prisma.passkey.update({
    where: { id: passkey.id },
    data: {
      counter: BigInt(verified.newCounter),
      backedUp: verified.backedUp,
      lastUsedAt: new Date(),
    },
  });
}

async function startReauthentication(userId) {
  const options = await userAuthenticationOptions(userId);
  const challengeId = await saveChallenge(
    "REAUTHENTICATION",
    options.challenge,
    userId,
  );
  return { challengeId, options };
}

async function finishReauthentication(userId, { challengeId, response }) {
  const expected = await takeChallenge(challengeId, "REAUTHENTICATION", userId);
  if (!expected) throw webauthn.verificationFailed();
  await verifyUserPasskey(userId, response, expected);
}

module.exports = {
  startRegistration,
  finishRegistration,
  listPasskeys,
  deletePasskey,
  startLogin,
  finishLogin,
  userAuthenticationOptions,
  verifyUserPasskey,
  startReauthentication,
  finishReauthentication,
};
