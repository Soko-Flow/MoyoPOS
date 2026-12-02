const { Router } = require("express");
const validate = require("../../../middleware/validate");
const requireTurnstile = require("../../../middleware/turnstile");
const {
  authLimiter,
  registerLimiter,
} = require("../../../middleware/security");
const schema = require("../auth.schema");
const controller = require("../controllers/auth.controller");

const router = Router();

router.post(
  "/register",
  registerLimiter,
  requireTurnstile,
  validate(schema.register),
  controller.register,
);

router.post(
  "/resend-code",
  registerLimiter,
  requireTurnstile,
  validate(schema.resendCode),
  controller.resendCode,
);

router.post(
  "/verify-email",
  authLimiter,
  validate(schema.verifyEmail),
  controller.verifyEmail,
);

module.exports = router;
