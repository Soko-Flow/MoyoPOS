const env = require("../../config/env");

function readKey(name, value) {
  if (!value) throw new Error(`${name} is required`);
  const key = Buffer.from(value, "base64");
  if (key.length < 32) {
    throw new Error(`${name} must be base64 for at least 32 random bytes`);
  }
  return key;
}

module.exports = {
  accessTokenKey: () =>
    readKey("AUTH_ACCESS_TOKEN_SECRET", env.AUTH_ACCESS_TOKEN_SECRET),

  otpPepper: () => readKey("AUTH_OTP_PEPPER", env.AUTH_OTP_PEPPER),

  accessTokenTtlSeconds: env.AUTH_ACCESS_TOKEN_TTL_SECONDS,
  refreshTokenTtlDays: env.AUTH_REFRESH_TOKEN_TTL_DAYS,
  otpTtlSeconds: env.AUTH_OTP_TTL_SECONDS,
  otpMaxAttempts: env.AUTH_OTP_MAX_ATTEMPTS,
  issuer: env.AUTH_TOKEN_ISSUER,
  audience: env.AUTH_TOKEN_AUDIENCE,
  otpResendCooldownSeconds: env.AUTH_OTP_RESEND_COOLDOWN_SECONDS,
  pendingUserTtlDays: env.AUTH_PENDING_USER_TTL_DAYS,
  sessionMaxDays: env.AUTH_SESSION_MAX_DAYS,
  maxSessions: env.AUTH_MAX_SESSIONS,
  passkeyChallengeTtlSeconds: env.PASSKEY_CHALLENGE_TTL_SECONDS,
  maxPasskeys: env.AUTH_MAX_PASSKEYS,
  mfaEncryptionKey: () => {
    const key = readKey("AUTH_MFA_ENCRYPTION_KEY", env.AUTH_MFA_ENCRYPTION_KEY);
    if (key.length !== 32) {
      throw new Error(
        "AUTH_MFA_ENCRYPTION_KEY must be base64 for exactly 32 bytes",
      );
    }
    return key;
  },
  mfaIssuer: env.AUTH_MFA_ISSUER,
  mfaLoginTtlSeconds: env.AUTH_MFA_LOGIN_TTL_SECONDS,
  recoveryCodeCount: 10,
  reauthMaxAgeSeconds: env.AUTH_REAUTH_MAX_AGE_SECONDS,
  approvalTtlSeconds: env.AUTH_APPROVAL_TTL_SECONDS,
  activityDays: env.AUTH_ACTIVITY_DAYS,
  securityEventRetentionDays: env.SECURITY_EVENT_RETENTION_DAYS,
};
