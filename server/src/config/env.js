const path = require("node:path");
require("dotenv").config({
  path: path.join(__dirname, "../../.env"),
  quiet: true,
});
const { z } = require("zod");
const optionalString = z.preprocess(
  (v) => (v === "" ? undefined : v),
  z.string().min(1).optional(),
);

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("production"),
  PORT: z.coerce.number().int().positive().default(4000),
  LOG_LEVEL: z
    .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
    .default("info"),
  CORS_ORIGINS: z
    .string()
    .default("http://localhost:5173")
    .transform((value) =>
      value
        .split(",")
        .map((origin) => origin.trim().replace(/\/+$/, ""))
        .filter(Boolean),
    ),
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
  RATE_LIMIT_WINDOW_MS: z.coerce
    .number()
    .int()
    .positive()
    .default(15 * 60 * 1000),
  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(1000),
  USER_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(600),
  AUTH_RATE_LIMIT_WINDOW_MS: z.coerce
    .number()
    .int()
    .positive()
    .default(15 * 60 * 1000),
  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(10),
  REGISTER_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(20),
  DATABASE_URL: z.preprocess(
    (v) => (v === "" ? undefined : v),
    z.string().url("DATABASE_URL must be a valid URL").optional(),
  ),
  SENTRY_DSN: z.preprocess(
    (v) => (v === "" ? undefined : v),
    z.string().url().optional(),
  ),
  SENTRY_TRACES_SAMPLE_RATE: z.coerce.number().min(0).max(1).default(0.1),
  SENTRY_RELEASE: z.string().optional(),
  REDIS_URL: z.preprocess(
    (v) => (v === "" ? undefined : v),
    z.string().url().optional(),
  ),
  QUEUE_PREFIX: z.string().min(1).default("moyo:bull"),
  R2_ACCOUNT_ID: optionalString,
  R2_ACCESS_KEY_ID: optionalString,
  R2_SECRET_ACCESS_KEY: optionalString,
  R2_BUCKET: optionalString,
  TURNSTILE_SECRET_KEY: optionalString,
  AUTH_ACCESS_TOKEN_SECRET: optionalString,
  AUTH_OTP_PEPPER: optionalString,
  AUTH_ACCESS_TOKEN_TTL_SECONDS: z.coerce
    .number()
    .int()
    .positive()
    .default(600),
  AUTH_REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(30),
  AUTH_OTP_TTL_SECONDS: z.coerce.number().int().positive().default(300),
  AUTH_OTP_MAX_ATTEMPTS: z.coerce.number().int().positive().default(5),
  AUTH_TOKEN_ISSUER: z.string().min(1).default("moyo-server"),
  AUTH_TOKEN_AUDIENCE: z.string().min(1).default("moyo-api"),
  SMTP_HOST: optionalString,
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_SECURE: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  SMTP_USER: optionalString,
  SMTP_PASSWORD: optionalString,
  SMTP_FROM_EMAIL: z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.string().email().optional(),
  ),
  SMTP_FROM_NAME: z.string().trim().min(1).default("Moyo"),
  AUTH_OTP_RESEND_COOLDOWN_SECONDS: z.coerce
    .number()
    .int()
    .positive()
    .default(60),
  AUTH_PENDING_USER_TTL_DAYS: z.coerce.number().int().positive().default(7),
  AUTH_SESSION_MAX_DAYS: z.coerce.number().int().positive().default(90),
  AUTH_MAX_SESSIONS: z.coerce.number().int().positive().default(10),
  GEOIP_DB_PATH: optionalString,
  GEOCODER_URL: z
    .union([z.literal(""), z.string().url()])
    .default("https://nominatim.openstreetmap.org"),
  GEOCODER_USER_AGENT: z
    .string()
    .trim()
    .min(1)
    .default("Moyo/1.0 (+https://moyopos.com)"),
  APP_TIMEZONE: z.string().min(1).default("Africa/Kigali"),
  SITE_URL: z
    .string()
    .url()
    .default("https://moyopos.com")
    .transform((value) => value.replace(/\/+$/, "")),
  COMPANY_INVITATION_TTL_DAYS: z.coerce
    .number()
    .int()
    .min(1)
    .max(30)
    .default(7),
  COMPANY_MAX_PENDING_INVITATIONS: z.coerce
    .number()
    .int()
    .positive()
    .default(100),
  // How many businesses one account can belong to (as owner or staff).
  // One for now; several businesses per account come in a later version.
  COMPANY_MAX_PER_USER: z.coerce.number().int().positive().default(1),
  // The seller block on Moyo's invoices and receipts. Address lines are
  // separated by "|". Documents aren't sent until the name is set.
  BILLING_SELLER_NAME: optionalString,
  BILLING_SELLER_ADDRESS: optionalString,
  BILLING_SELLER_EMAIL: z.preprocess(
    (v) => (v === "" ? undefined : v),
    z.string().trim().email().optional(),
  ),
  BILLING_SELLER_PHONE: optionalString,
  BILLING_SELLER_TAX_ID: optionalString,
  GOOGLE_CLIENT_ID: optionalString,
  GOOGLE_CLIENT_SECRET: optionalString,
  PASSKEY_RP_ID: optionalString,
  PASSKEY_RP_NAME: z.string().trim().min(1).default("Moyo"),
  PASSKEY_ORIGINS: z
    .string()
    .default("")
    .transform((value) =>
      value
        .split(",")
        .map((origin) => origin.trim().replace(/\/+$/, ""))
        .filter(Boolean),
    ),
  PASSKEY_CHALLENGE_TTL_SECONDS: z.coerce
    .number()
    .int()
    .positive()
    .default(300),
  AUTH_MAX_PASSKEYS: z.coerce.number().int().positive().default(10),
  AUTH_MFA_ENCRYPTION_KEY: optionalString,
  AUTH_MFA_ISSUER: z.string().trim().min(1).default("Moyo"),
  AUTH_MFA_LOGIN_TTL_SECONDS: z.coerce.number().int().positive().default(300),
  AUTH_REAUTH_MAX_AGE_SECONDS: z.coerce.number().int().positive().default(600),
  AUTH_APPROVAL_TTL_SECONDS: z.coerce.number().int().positive().default(300),
  AUTH_ACTIVITY_DAYS: z.coerce.number().int().positive().default(90),
  SECURITY_EVENT_RETENTION_DAYS: z.coerce
    .number()
    .int()
    .min(90, "Keep security events for at least 90 days")
    .default(365),
  NOTIFICATION_RETENTION_DAYS: z.coerce.number().int().positive().default(90),
  NOTIFICATION_UNREAD_RETENTION_DAYS: z.coerce
    .number()
    .int()
    .positive()
    .default(180),
  NOTIFICATION_STREAM_MAX_PER_USER: z.coerce
    .number()
    .int()
    .positive()
    .default(5),
  NOTIFICATION_HEARTBEAT_SECONDS: z.coerce.number().int().min(5).default(25),

  PUBLIC_API_URL: z.preprocess(
    (v) => (v === "" ? undefined : v),
    z.string().url().optional(),
  ),
  MARKETING_UNSUBSCRIBE_SECRET: z.preprocess(
    (v) => (v === "" ? undefined : v),
    z.string().min(32, "Use at least 32 characters").optional(),
  ),
  SES_SNS_TOPIC_ARN: z.preprocess(
    (v) => (v === "" ? undefined : v),
    z
      .string()
      .regex(
        /^arn:aws[a-z-]*:sns:[a-z0-9-]+:\d{12}:[\w-]{1,256}$/,
        "Invalid SNS topic ARN",
      )
      .optional(),
  ),

  MARKETING_SMTP_HOST: optionalString,
  MARKETING_SMTP_PORT: z.coerce.number().int().positive().default(587),
  MARKETING_SMTP_USER: optionalString,
  MARKETING_SMTP_PASSWORD: optionalString,
  MARKETING_FROM_EMAIL: z.preprocess(
    (v) => (v === "" ? undefined : v),
    z.string().email().optional(),
  ),
  MARKETING_FROM_NAME: z.string().trim().min(1).default("MoyoPOS"),
  MARKETING_REPLY_TO: z.preprocess(
    (v) => (v === "" ? undefined : v),
    z.string().email().optional(),
  ),
  MARKETING_SES_CONFIGURATION_SET: z.preprocess(
    (v) => (v === "" ? undefined : v),
    z
      .string()
      .regex(/^[A-Za-z0-9_-]{1,64}$/, "Invalid configuration set name")
      .optional(),
  ),
  MARKETING_SEND_RATE: z.coerce.number().int().positive().max(500).default(1),
  MARKETING_POSTAL_ADDRESS: z.preprocess(
    (v) => (v === "" ? undefined : v),
    z.string().trim().min(10).max(300).optional(),
  ),
  PAWAPAY_ENVIRONMENT: z.enum(["sandbox", "production"]).default("sandbox"),
  PAWAPAY_API_TOKEN: optionalString,
  PAWAPAY_SIGNING_KEY_ID: optionalString,
  PAWAPAY_SIGNING_PRIVATE_KEY: optionalString,
  PAWAPAY_REQUIRE_SIGNED_CALLBACKS: z
    .enum(["true", "false"])
    .default("true")
    .transform((value) => value === "true"),
  PAYMENTS_ENCRYPTION_KEY: optionalString,
});

const result = schema.safeParse(process.env);

if (!result.success) {
  console.error("Invalid environment variables:");
  for (const issue of result.error.issues) {
    console.error(` - ${issue.path.join(".")}: ${issue.message}`);
  }
  process.exit(1);
}

module.exports = Object.freeze(result.data);
