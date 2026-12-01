const helmet = require("helmet");
const cors = require("cors");
const compression = require("compression");
const rateLimit = require("express-rate-limit");
const env = require("../config/env");
const { TooManyRequestsError } = require("../errors");

const securityHeaders = helmet();

const corsMiddleware = cors({
  origin(origin, callback) {
    if (!origin || env.CORS_ORIGINS.includes(origin))
      return callback(null, true);
    callback(null, false);
  },
  credentials: true,
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: [
    "Content-Type",
    "Authorization",
    "X-Request-Id",
    "Idempotency-Key",
  ],
  exposedHeaders: ["X-Request-Id"],
  maxAge: 600,
});

const compress = compression();

const handler = (req, res, next) => next(new TooManyRequestsError());

const globalLimiter = rateLimit({
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  limit: env.RATE_LIMIT_MAX,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skip: (req) =>
    (req.method === "GET" || req.method === "HEAD") && req.path === "/health",
  handler,
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  handler,
});

module.exports = {
  securityHeaders,
  corsMiddleware,
  compress,
  globalLimiter,
  authLimiter,
};
