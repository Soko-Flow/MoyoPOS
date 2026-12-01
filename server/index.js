require("./instrument");

const express = require("express");
const Sentry = require("@sentry/node");
const env = require("./src/config/env");
const logger = require("./src/lib/logger");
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

const app = express();

app.disable("x-powered-by");
app.set("trust proxy", env.TRUST_PROXY);

app.use(requestId);
app.use(httpLogger);
app.use(securityHeaders);
app.use(corsMiddleware);
app.use(compress);
app.use(globalLimiter);
app.use(express.json({ limit: "1mb" }));

app.get("/health", (req, res) => {
  res.json({
    status: "ok",
    service: "sokoflow-server",
    time: new Date().toISOString(),
  });
});

app.get("/api", (req, res) => {
  res.json({ message: "Welcome to the SokoFlow API" });
});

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

if (require.main === module) {
  const server = app.listen(env.PORT, () => {
    logger.info({ port: env.PORT, env: env.NODE_ENV }, "Server started");
  });

  const fatal = (message) => (err) => {
    logger.fatal({ err }, message);
    Sentry.flush(2000).finally(() => process.exit(1));
  };
  process.on("unhandledRejection", fatal("Unhandled promise rejection"));
  process.on("uncaughtException", fatal("Uncaught exception"));

  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.on(signal, () => {
      logger.info({ signal }, "Shutting down");
      const force = setTimeout(() => process.exit(1), 10000);
      force.unref();
      server.close(async () => {
        await Sentry.close(2000);
        process.exit(0);
      });
    });
  }
}

module.exports = app;
