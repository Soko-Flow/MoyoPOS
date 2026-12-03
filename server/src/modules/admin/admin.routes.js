const { Router } = require("express");
const validate = require("../../middleware/validate");
const authenticate = require("../../middleware/authenticate");
const requireSystemAdmin = require("../../middleware/requireSystemAdmin");
const requireRecentAuth = require("../../middleware/requireRecentAuth");
const { userLimiter } = require("../../middleware/security");
const schema = require("./admin.schema");
const controller = require("./admin.controller");

const router = Router();

router.use(authenticate, userLimiter, requireSystemAdmin);

router.get("/users", validate(schema.listUsers), controller.listUsers);
router.get("/users/:id", validate(schema.userParams), controller.getUser);
router.get(
  "/users/:id/events",
  validate(schema.userEvents),
  controller.userEvents,
);

router.post(
  "/users/:id/suspend",
  requireRecentAuth(),
  validate(schema.suspend),
  controller.suspendUser,
);
router.post(
  "/users/:id/reactivate",
  requireRecentAuth(),
  validate(schema.userParams),
  controller.reactivateUser,
);
router.delete(
  "/users/:id/sessions",
  requireRecentAuth(),
  validate(schema.userParams),
  controller.revokeUserSessions,
);
router.post(
  "/users/:id/mfa/reset",
  requireRecentAuth(),
  validate(schema.withApproval),
  controller.resetUserMfa,
);
router.put(
  "/users/:id/role",
  requireRecentAuth(),
  validate(schema.setRole),
  controller.setUserRole,
);
router.delete(
  "/users/:id",
  requireRecentAuth(),
  validate(schema.withApproval),
  controller.deleteUser,
);

router.get(
  "/security-events",
  validate(schema.events),
  controller.securityEvents,
);
router.get("/security-events/verify", controller.verifySecurityEvents);

module.exports = router;
