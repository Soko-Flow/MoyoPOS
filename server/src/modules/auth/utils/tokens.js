const { createHash, randomBytes, randomUUID } = require("node:crypto");
const jwt = require("jsonwebtoken");
const config = require("../auth.config");

function createAccessToken({ userId, sessionId }) {
  return jwt.sign(
    { sid: sessionId, tokenUse: "access" },
    config.accessTokenKey(),
    {
      algorithm: "HS256",
      subject: userId,
      issuer: config.issuer,
      audience: config.audience,
      expiresIn: config.accessTokenTtlSeconds,
      jwtid: randomUUID(),
    },
  );
}

function verifyAccessToken(token) {
  const key = config.accessTokenKey();

  try {
    const claims = jwt.verify(token, key, {
      algorithms: ["HS256"],
      issuer: config.issuer,
      audience: config.audience,
    });

    if (
      typeof claims !== "object" ||
      typeof claims.sub !== "string" ||
      typeof claims.sid !== "string" ||
      claims.tokenUse !== "access"
    ) {
      return null;
    }

    return {
      userId: claims.sub,
      sessionId: claims.sid,
      tokenId: claims.jti,
      expiresAt: claims.exp * 1000,
    };
  } catch {
    return null;
  }
}

function createRefreshToken() {
  const token = randomBytes(32).toString("base64url");
  const tokenHash = hashRefreshToken(token);
  const expiresAt = new Date(
    Date.now() + config.refreshTokenTtlDays * 24 * 60 * 60 * 1000,
  );

  return { token, tokenHash, expiresAt };
}

function hashRefreshToken(token) {
  return createHash("sha256").update(token).digest("hex");
}

module.exports = {
  createAccessToken,
  verifyAccessToken,
  createRefreshToken,
  hashRefreshToken,
};
