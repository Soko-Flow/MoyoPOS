const pino = require("pino");
const env = require("../config/env");
const requestContext = require("./requestContext");

const isDev = env.NODE_ENV === "development";

const logger = pino({
  level: env.LOG_LEVEL,
  base: { service: "marketflow-server", env: env.NODE_ENV },
  timestamp: pino.stdTimeFunctions.isoTime,
  redact: {
    paths: [
      "req.headers.authorization",
      "req.headers.cookie",
      'res.headers["set-cookie"]',
      "password",
      "*.password",
      "*.passwordConfirmation",
      "*.token",
      "*.accessToken",
      "*.refreshToken",
      "*.secret",
    ],
    censor: "[REDACTED]",
  },
  mixin() {
    const store = requestContext.get();
    return store ? { requestId: store.requestId } : {};
  },
  ...(isDev && {
    transport: {
      target: "pino-pretty",
      options: {
        colorize: true,
        translateTime: "HH:MM:ss",
        ignore: "pid,hostname,service,env",
      },
    },
  }),
});

module.exports = logger;
