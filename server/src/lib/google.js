const env = require("../config/env");
const { AppError, ExternalServiceError } = require("../errors");
const logger = require("./logger").child({ module: "google" });

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const ISSUERS = new Set(["https://accounts.google.com", "accounts.google.com"]);

const authFailed = () =>
  new AppError("Google sign-in failed. Please try again.", {
    statusCode: 401,
    code: "GOOGLE_AUTH_FAILED",
  });

function assertConfigured() {
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
    throw new AppError("Google sign-in is not configured", {
      statusCode: 503,
      code: "GOOGLE_NOT_CONFIGURED",
    });
  }
}

function decodeJwtPayload(jwt) {
  const parts = typeof jwt === "string" ? jwt.split(".") : [];
  if (parts.length !== 3) throw authFailed();
  try {
    return JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
  } catch {
    throw authFailed();
  }
}

function checkClaims(claims, now = Date.now()) {
  if (
    !ISSUERS.has(claims?.iss) ||
    claims.aud !== env.GOOGLE_CLIENT_ID ||
    typeof claims.exp !== "number" ||
    claims.exp * 1000 <= now ||
    typeof claims.sub !== "string" ||
    !claims.sub ||
    typeof claims.email !== "string"
  ) {
    throw authFailed();
  }
  if (claims.email_verified !== true && claims.email_verified !== "true") {
    throw new AppError("Your Google email address isn't verified", {
      statusCode: 403,
      code: "GOOGLE_EMAIL_NOT_VERIFIED",
    });
  }

  const name = typeof claims.name === "string" ? claims.name.trim() : "";
  return {
    sub: claims.sub,
    email: claims.email.trim().toLowerCase(),
    name: name ? name.slice(0, 100) : null,
  };
}

async function exchangeCode({ code, codeVerifier, redirectUri }) {
  assertConfigured();

  let res;
  let data;
  try {
    res = await fetch(TOKEN_URL, {
      method: "POST",
      body: new URLSearchParams({
        code,
        code_verifier: codeVerifier,
        redirect_uri: redirectUri,
        client_id: env.GOOGLE_CLIENT_ID,
        client_secret: env.GOOGLE_CLIENT_SECRET,
        grant_type: "authorization_code",
      }),
      signal: AbortSignal.timeout(5000),
    });
    data = await res.json();
  } catch (err) {
    throw new ExternalServiceError("Could not reach Google", { cause: err });
  }

  if (!res.ok || typeof data?.id_token !== "string") {
    logger.warn(
      { status: res.status, error: data?.error },
      "Google code exchange failed",
    );
    throw authFailed();
  }

  return checkClaims(decodeJwtPayload(data.id_token));
}

module.exports = { exchangeCode, checkClaims, decodeJwtPayload };
