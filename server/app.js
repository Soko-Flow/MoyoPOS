require("./instrument");

const express = require("express");
const env = require("./src/config/env");
const requestId = require("./src/middleware/requestId");
const httpLogger = require("./src/middleware/httpLogger");
const {
  securityHeaders,
  corsMiddleware,
  compress,
  globalLimiter,
} = require("./src/middleware/security");
const notFound = require("./src/middleware/notFound");
const errorHandler = require("./src/middleware/errorHandler");
const { ForbiddenError } = require("./src/errors");
const { pingRedis } = require("./src/lib/redis");
const { pingDatabase } = require("./src/lib/database");

const app = express();

app.disable("x-powered-by");
app.set("trust proxy", env.TRUST_PROXY);

app.use(requestId);
app.use(httpLogger);
app.use(securityHeaders);
app.use(corsMiddleware);
app.use(compress);
app.use(globalLimiter);
const PAWAPAY_CALLBACKS = "/api/v1/webhooks/pawapay/";
app.use(
  express.json({
    limit: "1mb",
    verify: (req, res, buf) => {
      if (req.originalUrl.startsWith(PAWAPAY_CALLBACKS)) req.rawBody = buf;
    },
  }),
);

app.get("/health", (req, res) => {
  res.json({
    status: "ok",
    service: "moyo-server",
    time: new Date().toISOString(),
  });
});

app.get("/ready", async (req, res) => {
  const [database, redis] = await Promise.all([pingDatabase(), pingRedis()]);
  const ready = database !== "down" && redis !== "down";
  res.status(ready ? 200 : 503).json({
    status: ready ? "ready" : "not_ready",
    checks: { database, redis },
  });
});

app.use("/api", require("./src/routes"));

if (env.NODE_ENV !== "production") {
  app.get("/__debug/error", () => {
    throw new Error("Test error for Sentry");
  });
  app.get("/__debug/forbidden", () => {
    throw new ForbiddenError();
  });
}

app.use(notFound);
app.use(errorHandler);

module.exports = app;
