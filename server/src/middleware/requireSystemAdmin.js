const { AppError, ForbiddenError } = require("../errors");
const { ROLES } = require("../modules/admin/admin.roles");
const { recordEvent } = require("../modules/security/security.service");
const clientContext = require("../utils/clientContext");

async function requireSystemAdmin(req, res, next) {
  if (req.user.role !== ROLES.SYSTEM_ADMIN) {
    await recordEvent("authz_fail", {
      userId: req.user.id,
      context: clientContext(req),
      metadata: {
        path: req.originalUrl.split("?")[0],
        required: "SYSTEM_ADMIN",
      },
    });
    throw new ForbiddenError();
  }
  if (!req.user.strongAuth) {
    throw new AppError(
      "Admin tools need a passkey or two-factor sign-in. Confirm it's you with one.",
      { statusCode: 403, code: "STRONG_AUTH_REQUIRED" },
    );
  }
  next();
}

module.exports = requireSystemAdmin;
