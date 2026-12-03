const { getPrisma } = require("../lib/database");
const { UnauthorizedError } = require("../errors");
const { verifyAccessToken } = require("../modules/auth/utils/tokens");
const { recordEvent } = require("../modules/security/security.service");
const clientContext = require("../utils/clientContext");

const BEARER = /^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/;

const reported = new Set();
const MAX_REPORTED = 10_000;

function deadSessionReason(session) {
  if (session.revokedAt) return "REVOKED";
  if (session.expiresAt <= new Date()) return "EXPIRED";
  if (session.user.status !== "ACTIVE") return `USER_${session.user.status}`;
  return null;
}

async function reportDeadSession(req, sessionId, session, reason) {
  if (reported.has(sessionId)) return;
  if (reported.size >= MAX_REPORTED) reported.clear();
  reported.add(sessionId);
  await recordEvent("session_use_after_expire", {
    userId: session.userId,
    sessionId,
    device: { id: session.deviceId, name: session.deviceName },
    context: clientContext(req),
    metadata: { reason },
  });
}

async function authenticate(req, res, next) {
  const match = BEARER.exec(req.get("authorization") ?? "");
  if (!match) throw new UnauthorizedError();

  const claims = verifyAccessToken(match[1]);
  if (!claims) throw new UnauthorizedError("Invalid or expired access token");

  const session = await getPrisma().authSession.findUnique({
    where: { id: claims.sessionId },
    select: {
      userId: true,
      revokedAt: true,
      expiresAt: true,
      authenticatedAt: true,
      authMethod: true,
      mfaVerifiedAt: true,
      deviceId: true,
      deviceName: true,
      user: { select: { status: true, role: { select: { key: true } } } },
    },
  });

  if (!session || session.userId !== claims.userId) {
    throw new UnauthorizedError("Session is no longer valid");
  }
  const reason = deadSessionReason(session);
  if (reason) {
    await reportDeadSession(req, claims.sessionId, session, reason);
    throw new UnauthorizedError("Session is no longer valid");
  }

  req.user = {
    id: claims.userId,
    sessionId: claims.sessionId,
    role: session.user.role?.key ?? null,
    authenticatedAt: session.authenticatedAt,
    strongAuth:
      session.authMethod === "PASSKEY" || Boolean(session.mfaVerifiedAt),
    deviceId: session.deviceId,
    deviceName: session.deviceName,
    tokenExpiresAt: claims.expiresAt,
  };
  next();
}

module.exports = authenticate;
