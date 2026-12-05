const { Router } = require("express");
const validate = require("../../../middleware/validate");
const authenticate = require("../../../middleware/authenticate");
const requireTurnstile = require("../../../middleware/turnstile");
const {
  registerLimiter,
  userLimiter,
} = require("../../../middleware/security");
const schema = require("../validation/members.schema");
const controller = require("../controllers/invitations.controller");

const router = Router();

router.post(
  "/lookup",
  registerLimiter,
  validate(schema.lookupInvitation),
  controller.lookup,
);
router.post(
  "/accept",
  registerLimiter,
  requireTurnstile,
  validate(schema.acceptInvitation),
  controller.accept,
);
router.post(
  "/join",
  authenticate,
  userLimiter,
  validate(schema.joinInvitation),
  controller.join,
);

router.post(
  "/decline",
  registerLimiter,
  validate(schema.declineInvitation),
  controller.decline,
);

module.exports = router;
