const { createHash } = require("node:crypto");
const Sentry = require("@sentry/node");
const env = require("../../../config/env");
const { getPrisma } = require("../../../lib/database");
const { lookupIp } = require("../../../lib/geoip");
const logger = require("../../../lib/logger").child({ module: "sessions" });
const { AppError, NotFoundError } = require("../../../errors");
const { enqueue } = require("../../../queues");
const JOB_NAMES = require("../../../queues/jobNames");
const {
  createAccessToken,
  createRefreshToken,
  hashRefreshToken,
} = require("../utils/tokens");
const {
  checkPassword,
  hashPassword,
  needsRehash,
} = require("../utils/password");
const { resendVerificationCode } = require("./auth.service");
const config = require("../auth.config");

const DAY_MS = 24 * 60 * 60 * 1000;
const NOTIFY_EVERY_SIGN_IN = env.NODE_ENV === "development";

const invalidCredentials = () =>
  new AppError("Invalid email or password", {
    statusCode: 401,
    code: "INVALID_CREDENTIALS",
  });

const invalidRefreshToken = () =>
  new AppError("Invalid or expired refresh token", {
    statusCode: 401,
    code: "INVALID_REFRESH_TOKEN",
  });

const hashDeviceId = (deviceId) =>
  createHash("sha256").update(deviceId).digest("hex");

const formatTime = (date) =>
  new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: env.APP_TIMEZONE,
    timeZoneName: "short",
  }).format(date);

const formatLocation = ({ city, country }) =>
  [city, country].filter(Boolean).join(", ") || null;

async function startSession(
  user,
  device,
  { ip, userAgent },
  authMethod = "PASSWORD",
  { mfaVerified = false } = {},
) {
  const prisma = getPrisma();
  const now = new Date();
  const location = lookupIp(ip);
  const sessionExpiresAt = new Date(
    now.getTime() + config.sessionMaxDays * DAY_MS,
  );
  const deviceIdHash = hashDeviceId(device.id);

  const { sessionId, refresh, notify, newDevice } = await prisma.$transaction(
    async (tx) => {
      const known = await tx.userDevice.findUnique({
        where: { userId_deviceIdHash: { userId: user.id, deviceIdHash } },
        select: { id: true },
      });
      const hadOtherDevices =
        !known &&
        (await tx.userDevice.count({ where: { userId: user.id } })) > 0;

      const deviceData = {
        name: device.name,
        platform: device.platform,
        appVersion: device.appVersion ?? null,
        lastSeenAt: now,
      };
      const { id: deviceId } = known
        ? await tx.userDevice.update({
            where: { id: known.id },
            data: deviceData,
            select: { id: true },
          })
        : await tx.userDevice.create({
            data: { userId: user.id, deviceIdHash, ...deviceData },
            select: { id: true },
          });

      await revokeSessions(tx, { deviceId }, "REPLACED");

      const session = await tx.authSession.create({
        data: {
          userId: user.id,
          deviceId,
          authMethod,
          deviceName: device.name,
          ipAddress: ip ?? null,
          userAgent: userAgent ?? null,
          country: location.country,
          city: location.city,
          lastSeenAt: now,
          expiresAt: sessionExpiresAt,
          mfaVerifiedAt: mfaVerified ? now : null,
        },
        select: { id: true },
      });

      const issued = await issueRefreshToken(tx, session.id, sessionExpiresAt);

      const overflow = await tx.authSession.findMany({
        where: { userId: user.id, revokedAt: null, expiresAt: { gt: now } },
        orderBy: { lastSeenAt: "desc" },
        skip: config.maxSessions,
        select: { id: true },
      });
      if (overflow.length) {
        await revokeSessions(
          tx,
          { id: { in: overflow.map((s) => s.id) } },
          "SESSION_LIMIT",
        );
      }

      return {
        sessionId: session.id,
        refresh: issued,
        newDevice: !known,
        notify: NOTIFY_EVERY_SIGN_IN || hadOtherDevices,
      };
    },
  );

  if (notify) {
    await queueNewDeviceEmail(
      {
        name: user.name,
        deviceName: device.name,
        platform: device.platform,
        ipAddress: ip ?? null,
        location: formatLocation(location),
        time: formatTime(now),
      },
      user.email,
      user.id,
    );
  }

  logger.info(
    { userId: user.id, sessionId, newDevice, emailed: notify },
    "User signed in",
  );

  return {
    user: { id: user.id, name: user.name, email: user.email },
    session: { id: sessionId, expiresAt: sessionExpiresAt.toISOString() },
    tokens: tokenResponse({ userId: user.id, sessionId, refresh }),
  };
}

async function revokeSessions(db, where, reason) {
  const sessions = await db.authSession.findMany({
    where: { ...where, revokedAt: null },
    select: { id: true },
  });
  if (sessions.length === 0) return 0;

  const ids = sessions.map((s) => s.id);
  const now = new Date();
  await db.authSession.updateMany({
    where: { id: { in: ids } },
    data: { revokedAt: now, revokeReason: reason },
  });
  await db.refreshToken.updateMany({
    where: { sessionId: { in: ids }, revokedAt: null },
    data: { revokedAt: now },
  });
  return ids.length;
}

async function issueRefreshToken(db, sessionId, sessionExpiresAt) {
  const refresh = createRefreshToken();
  const expiresAt = new Date(
    Math.min(refresh.expiresAt.getTime(), sessionExpiresAt.getTime()),
  );
  await db.refreshToken.create({
    data: { sessionId, tokenHash: refresh.tokenHash, expiresAt },
  });
  return { token: refresh.token, expiresAt };
}

function tokenResponse({ userId, sessionId, refresh }) {
  return {
    tokenType: "Bearer",
    accessToken: createAccessToken({ userId, sessionId }),
    accessTokenExpiresIn: config.accessTokenTtlSeconds,
    refreshToken: refresh.token,
    refreshTokenExpiresAt: refresh.expiresAt.toISOString(),
  };
}

async function queueNewDeviceEmail(variables, to, userId) {
  try {
    await enqueue(
      "email",
      JOB_NAMES.EMAIL.SEND,
      { template: "new-device", to, variables },
      { removeOnComplete: true, removeOnFail: true },
    );
  } catch (err) {
    logger.error({ err, userId }, "Could not queue new-device email");
    Sentry.captureException(err);
  }
}

async function checkCredentials({ email, password }) {
  const prisma = getPrisma();

  const user = await prisma.user.findUnique({
    where: { email },
    select: {
      id: true,
      name: true,
      email: true,
      status: true,
      passwordHash: true,
    },
  });

  if (!(await checkPassword(password, user?.passwordHash))) {
    throw invalidCredentials();
  }

  if (user.status === "PENDING_EMAIL") {
    await resendVerificationCode({ email });
    throw new AppError("Verify your email to continue. We sent you a code.", {
      statusCode: 403,
      code: "EMAIL_NOT_VERIFIED",
    });
  }
  if (user.status !== "ACTIVE") {
    throw new AppError("This account is suspended", {
      statusCode: 403,
      code: "ACCOUNT_SUSPENDED",
    });
  }

  if (needsRehash(user.passwordHash)) {
    await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: await hashPassword(password) },
    });
  }

  return {
    id: user.id,
    name: user.name,
    email: user.email,
    status: user.status,
  };
}

async function refresh({ refreshToken }, { ip }) {
  const prisma = getPrisma();
  const now = new Date();
  const tokenHash = hashRefreshToken(refreshToken);
  const location = lookupIp(ip);

  const result = await prisma.$transaction(async (tx) => {
    const stored = await tx.refreshToken.findUnique({
      where: { tokenHash },
      select: {
        id: true,
        sessionId: true,
        expiresAt: true,
        consumedAt: true,
        revokedAt: true,
        session: {
          select: {
            userId: true,
            expiresAt: true,
            revokedAt: true,
            user: { select: { status: true } },
          },
        },
      },
    });
    if (!stored) return { error: "invalid" };

    if (stored.consumedAt) {
      await revokeSessions(tx, { id: stored.sessionId }, "REFRESH_TOKEN_REUSE");
      return { error: "reuse", sessionId: stored.sessionId };
    }

    const { session } = stored;
    if (
      stored.revokedAt ||
      stored.expiresAt <= now ||
      session.revokedAt ||
      session.expiresAt <= now ||
      session.user.status !== "ACTIVE"
    ) {
      return { error: "invalid" };
    }

    const consumed = await tx.refreshToken.updateMany({
      where: { id: stored.id, consumedAt: null, revokedAt: null },
      data: { consumedAt: now },
    });
    if (consumed.count === 0) return { error: "invalid" };

    const issued = await issueRefreshToken(
      tx,
      stored.sessionId,
      session.expiresAt,
    );
    await tx.authSession.update({
      where: { id: stored.sessionId },
      data: {
        lastSeenAt: now,
        ipAddress: ip ?? null,
        country: location.country,
        city: location.city,
      },
    });

    return {
      userId: session.userId,
      sessionId: stored.sessionId,
      refresh: issued,
    };
  });

  if (result.error === "reuse") {
    logger.warn(
      { sessionId: result.sessionId },
      "Refresh token reuse, session revoked",
    );
  }
  if (result.error) throw invalidRefreshToken();

  return { tokens: tokenResponse(result) };
}

async function logout({ refreshToken }) {
  const prisma = getPrisma();
  const stored = await prisma.refreshToken.findUnique({
    where: { tokenHash: hashRefreshToken(refreshToken) },
    select: { sessionId: true },
  });
  if (stored) await revokeSessions(prisma, { id: stored.sessionId }, "LOGOUT");
}

async function getMe(userId) {
  const user = await getPrisma().user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      name: true,
      email: true,
      emailVerifiedAt: true,
      createdAt: true,
    },
  });
  if (!user) throw new NotFoundError("User not found");
  return user;
}

async function listSessions(userId, currentSessionId) {
  const sessions = await getPrisma().authSession.findMany({
    where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
    orderBy: { lastSeenAt: "desc" },
    select: {
      id: true,
      deviceName: true,
      ipAddress: true,
      country: true,
      city: true,
      createdAt: true,
      lastSeenAt: true,
      device: { select: { platform: true, appVersion: true } },
    },
  });

  return sessions.map(({ device, ...s }) => ({
    ...s,
    platform: device?.platform ?? null,
    appVersion: device?.appVersion ?? null,
    current: s.id === currentSessionId,
  }));
}

async function revokeSession(userId, sessionId) {
  const count = await revokeSessions(
    getPrisma(),
    { id: sessionId, userId },
    "USER_REVOKED",
  );
  if (count === 0) throw new NotFoundError("Session not found");
}

async function revokeOtherSessions(userId, currentSessionId) {
  const revoked = await revokeSessions(
    getPrisma(),
    { userId, id: { not: currentSessionId } },
    "USER_REVOKED_OTHERS",
  );
  return { revoked };
}

module.exports = {
  checkCredentials,
  startSession,
  refresh,
  logout,
  getMe,
  listSessions,
  revokeSession,
  revokeOtherSessions,
  revokeSessions,
  formatTime,
  formatLocation,
};
