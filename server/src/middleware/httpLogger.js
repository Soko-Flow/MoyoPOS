const pinoHttp = require("pino-http");
const { randomUUID } = require("node:crypto");
const logger = require("../lib/logger");

const httpLogger = pinoHttp({
  logger,
  genReqId: (req) => req.id,
  customLogLevel: (req, res, err) => {
    if (err || res.statusCode >= 500) return "error";
    if (res.statusCode >= 400) return "warn";
    return "info";
  },
  autoLogging: {
    ignore: (req) => req.url === "/health" || req.url === "/ready",
  },
  serializers: {
    req: (req) => ({
      id: req.id,
      method: req.method,
      url: req.url ? req.url.split("?")[0] : undefined,
    }),
    res: (res) => ({ statusCode: res.statusCode }),
  },
});

module.exports = httpLogger;
