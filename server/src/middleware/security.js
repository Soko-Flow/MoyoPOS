const helmet = require("helmet");
const cors = require("cors");
const compression = require("compression");
const { rateLimit, ipKeyGenerator } = require("express-rate-limit");
const env = require("../config/env");
const { TooManyRequestsError } = require("../errors");
const { createRateLimitStore } = require("../lib/rateLimitStore");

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
  ],
  exposedHeaders: ["X-Request-Id", "RateLimit", "RateLimit-Policy"],
  maxAge: 600,
});

const compress = compression();

const handler = (req, res, next) => next(new TooManyRequestsError());

const common = {
  standardHeaders: "draft-7",
  legacyHeaders: false,
  passOnStoreError: true,
  handler,
};

const globalLimiter = rateLimit({
  ...common,
  store: createRateLimitStore("global"),
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  limit: env.RATE_LIMIT_MAX,
  skip: (req) =>
    (req.method === "GET" || req.method === "HEAD") &&
    (req.path === "/health" || req.path === "/ready"),
});

const userLimiter = rateLimit({
  ...common,
  store: createRateLimitStore("user"),
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  limit: env.USER_RATE_LIMIT_MAX,
  keyGenerator: (req) =>
    req.user?.id ? `user:${req.user.id}` : ipKeyGenerator(req.ip),
});

function identifierOf(req) {
  const raw = req.body?.email ?? req.body?.phone ?? "";
  return String(raw).trim().toLowerCase().slice(0, 254);
}

const authLimiter = rateLimit({
  ...common,
  store: createRateLimitStore("auth"),
  windowMs: env.AUTH_RATE_LIMIT_WINDOW_MS,
  limit: env.AUTH_RATE_LIMIT_MAX,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => `${ipKeyGenerator(req.ip)}|${identifierOf(req)}`,
});

const registerLimiter = rateLimit({
  ...common,
  store: createRateLimitStore("register"),
  windowMs: env.AUTH_RATE_LIMIT_WINDOW_MS,
  limit: env.REGISTER_RATE_LIMIT_MAX,
  keyGenerator: (req) => ipKeyGenerator(req.ip),
});

const passwordChangeLimiter = rateLimit({
  ...common,
  store: createRateLimitStore("password-change"),
  windowMs: env.AUTH_RATE_LIMIT_WINDOW_MS,
  limit: env.AUTH_RATE_LIMIT_MAX,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => `user:${req.user.id}`,
});

const mfaLimiter = rateLimit({
  ...common,
  store: createRateLimitStore("mfa"),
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
  userLimiter,
  authLimiter,
  registerLimiter,
  passwordChangeLimiter,
  mfaLimiter,
};
