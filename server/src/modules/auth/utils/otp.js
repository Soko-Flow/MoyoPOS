const {
  createHmac,
  randomInt,
  randomUUID,
  timingSafeEqual,
} = require("node:crypto");
const config = require("../auth.config");

function verifierFor(challengeId, code) {
  return createHmac("sha256", config.otpPepper())
    .update(`${challengeId}:${code}`)
    .digest("hex");
}

function createOtpChallenge() {
  const id = randomUUID();
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");

  return {
    id,
    code,
    verifier: verifierFor(id, code),
    expiresAt: new Date(Date.now() + config.otpTtlSeconds * 1000),
  };
}

function verifyOtp(challengeId, code, storedVerifier) {
  if (
    typeof code !== "string" ||
    !/^\d{6}$/.test(code) ||
    typeof storedVerifier !== "string" ||
    !/^[a-f0-9]{64}$/i.test(storedVerifier)
  ) {
    return false;
  }

  const expected = Buffer.from(verifierFor(challengeId, code), "hex");
  const stored = Buffer.from(storedVerifier, "hex");

  return timingSafeEqual(expected, stored);
}

module.exports = { createOtpChallenge, verifyOtp };
