const env = require("../config/env");
const logger = require("./logger").child({ module: "turnstile" });
const { ExternalServiceError } = require("../errors");

const VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

async function verifyTurnstile(token, remoteIp) {
  const body = new URLSearchParams({
    secret: env.TURNSTILE_SECRET_KEY,
    response: token,
  });
  if (remoteIp) body.set("remoteip", remoteIp);

  let data;
  try {
    const res = await fetch(VERIFY_URL, {
      method: "POST",
      body,
      signal: AbortSignal.timeout(5000),
    });
    data = await res.json();
  } catch (err) {
    throw new ExternalServiceError("Could not verify the challenge", {
      cause: err,
    });
  }

  if (!data.success) {
    logger.warn(
      { codes: data["error-codes"] },
      "Turnstile verification failed",
    );
  }
  return Boolean(data.success);
}

module.exports = { verifyTurnstile };
