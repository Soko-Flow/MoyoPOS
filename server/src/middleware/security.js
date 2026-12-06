const helmet = require("helmet");
const cors = require("cors");
const compression = require("compression");
const { rateLimit, ipKeyGenerator } = require("express-rate-limit");
const env = require("../config/env");
const { TooManyRequestsError } = require("../errors");
const { createRateLimitStore } = require("../lib/rateLimitStore");
const { recordEvent } = require("../modules/security/security.service");
const clientContext = require("../utils/clientContext");

const securityHeaders = helmet();

const corsMiddleware = cors({
  origin(origin, callback) {
    if (!origin || env.CORS_ORIGINS.includes(origin)) {
      return callback(null, true);
    }
    callback(null, false);
  },
  credentials: true,
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: [
    "Content-Type",
    "Authorization",
    "X-Request-Id",
    "Idempotency-Key",
    "X-Turnstile-Token",
    "X-Company-Id",
    // Sent by the apps when the API runs behind a free ngrok tunnel, which
    // otherwise answers browsers with its warning page.
    "ngrok-skip-browser-warning",
  ],
  // Content-Disposition carries the PDF filename for invoice downloads.
  exposedHeaders: [
    "X-Request-Id",
    "RateLimit",
    "RateLimit-Policy",
    "Content-Disposition",
  ],
  maxAge: 600,
});

const compress = compression();

function identifierOf(req) {
  const raw = req.body?.email ?? req.body?.phone ?? "";
  return String(raw).trim().toLowerCase().slice(0, 254);
}

const limitHandler = (name) => (req, res, next) => {
  if (req.rateLimit && req.rateLimit.used === req.rateLimit.limit + 1) {
    void recordEvent("excess_rate_limit_exceeded", {
      userId: req.user?.id,
      subject: identifierOf(req) || undefined,
      context: clientContext(req),
      metadata: { limiter: name, path: req.path },
    });
  }
  next(new TooManyRequestsError());
};

const limiter = (name, options) =>
  rateLimit({
    standardHeaders: "draft-7",
    legacyHeaders: false,
    passOnStoreError: true,
    store: createRateLimitStore(name),
    handler: limitHandler(name),
    ...options,
  });

const globalLimiter = limiter("global", {
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  limit: env.RATE_LIMIT_MAX,
  skip: (req) =>
    ((req.method === "GET" || req.method === "HEAD") &&
      (req.path === "/health" || req.path === "/ready")) ||
    (req.method === "POST" &&
      (req.path === "/api/v1/webhooks/ses" ||
        req.path.startsWith("/api/v1/webhooks/pawapay/"))),
});

const webhookLimiter = limiter("webhook", {
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  limit: env.RATE_LIMIT_MAX,
});

const userLimiter = limiter("user", {
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  limit: env.USER_RATE_LIMIT_MAX,
  keyGenerator: (req) =>
    req.user?.id ? `user:${req.user.id}` : ipKeyGenerator(req.ip),
});

const authLimiter = limiter("auth", {
  windowMs: env.AUTH_RATE_LIMIT_WINDOW_MS,
  limit: env.AUTH_RATE_LIMIT_MAX,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => `${ipKeyGenerator(req.ip)}|${identifierOf(req)}`,
});

const registerLimiter = limiter("register", {
  windowMs: env.AUTH_RATE_LIMIT_WINDOW_MS,
  limit: env.REGISTER_RATE_LIMIT_MAX,
  keyGenerator: (req) => ipKeyGenerator(req.ip),
});

const passwordChangeLimiter = limiter("password-change", {
  windowMs: env.AUTH_RATE_LIMIT_WINDOW_MS,
  limit: env.AUTH_RATE_LIMIT_MAX,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => `user:${req.user.id}`,
});

const mfaLimiter = limiter("mfa", {
  windowMs: env.AUTH_RATE_LIMIT_WINDOW_MS,
  limit: env.AUTH_RATE_LIMIT_MAX,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => `user:${req.user.id}`,
});

const reauthLimiter = limiter("reauth", {
  windowMs: env.AUTH_RATE_LIMIT_WINDOW_MS,
  limit: env.AUTH_RATE_LIMIT_MAX,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => `user:${req.user.id}`,
});

module.exports = {
  securityHeaders,
  corsMiddleware,
  compress,
  globalLimiter,
  webhookLimiter,
  userLimiter,
  authLimiter,
  registerLimiter,
  passwordChangeLimiter,
  mfaLimiter,
  reauthLimiter,
};
