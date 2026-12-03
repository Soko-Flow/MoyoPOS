const { getPrisma } = require("../lib/database");
const { UnauthorizedError } = require("../errors");
const { verifyAccessToken } = require("../modules/auth/utils/tokens");

const BEARER = /^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/;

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
      user: { select: { status: true } },
    },
  });

  if (
    !session ||
    session.userId !== claims.userId ||
    session.revokedAt ||
    session.expiresAt <= new Date() ||
    session.user.status !== "ACTIVE"
  ) {
    throw new UnauthorizedError("Session is no longer valid");
  }

  req.user = { id: claims.userId, sessionId: claims.sessionId };
  next();
}

module.exports = authenticate;
