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
const config = require("../auth.config");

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
  const prisma = getPrisma();
  const passkey = await prisma.passkey.findFirst({
    where: { id: passkeyId, userId },
    select: {
      id: true,
      deviceName: true,
      user: { select: { id: true, name: true, email: true } },
    },
  });
  if (!passkey) throw new NotFoundError("Passkey not found");

  await prisma.passkey.deleteMany({ where: { id: passkey.id, userId } });
  logger.info({ userId, passkeyId }, "Passkey removed");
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

async function finishLogin({ challengeId, response }) {
  const prisma = getPrisma();
  const expected = await takeChallenge(challengeId, "AUTHENTICATION");
  if (!expected) throw webauthn.authenticationFailed();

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
  if (!passkey || (userHandle && userHandle !== passkey.user.webauthnUserId)) {
    throw webauthn.authenticationFailed();
  }

  const { newCounter, backedUp } = await webauthn.verifyAuthentication(
    response,
    expected,
    passkey,
  );

  const { id, name, email, status } = passkey.user;
  if (status !== "ACTIVE") {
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

module.exports = {
  startRegistration,
  finishRegistration,
  listPasskeys,
  deletePasskey,
  startLogin,
  finishLogin,
};
