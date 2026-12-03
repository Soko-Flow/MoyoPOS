const { AppError } = require("../errors");
const config = require("../modules/auth/auth.config");
const { availableMethods } = require("../modules/auth/services/reauth.service");

function requireRecentAuth(maxAgeSeconds = config.reauthMaxAgeSeconds) {
  return async function recentAuth(req, res, next) {
    const at = req.user?.authenticatedAt;
    if (at && Date.now() - at.getTime() <= maxAgeSeconds * 1000) return next();

    throw new AppError("Confirm it's you to continue", {
      statusCode: 403,
      code: "REAUTH_REQUIRED",
      details: { maxAgeSeconds, methods: await availableMethods(req.user.id) },
    });
  };
}

module.exports = requireRecentAuth;
