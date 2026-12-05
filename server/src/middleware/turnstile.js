const env = require("../config/env");
const { verifyTurnstile } = require("../lib/turnstile");
const { AppError } = require("../errors");
const { recordEvent } = require("../modules/security/security.service");
const clientContext = require("../utils/clientContext");

async function requireTurnstile(req, res, next) {
  try {
    if (!env.TURNSTILE_SECRET_KEY) {
      if (env.NODE_ENV === "production") {
        throw new AppError("Challenge verification is not configured", {
          statusCode: 503,
          code: "TURNSTILE_NOT_CONFIGURED",
        });
      }
      return next();
    }

    const token = req.get("x-turnstile-token");
    if (!token || token.length > 2048) {
      throw new AppError("Challenge required", {
        statusCode: 403,
        code: "TURNSTILE_REQUIRED",
      });
    }
    if (!(await verifyTurnstile(token, req.ip))) {
      await recordEvent("turnstile_fail", {
        context: clientContext(req),
        metadata: { path: req.path },
      });
      throw new AppError("Challenge failed, please try again", {
        statusCode: 403,
        code: "TURNSTILE_FAILED",
      });
    }
    next();
  } catch (err) {
    next(err);
  }
}

module.exports = requireTurnstile;
