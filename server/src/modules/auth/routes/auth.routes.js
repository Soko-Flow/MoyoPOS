const { Router } = require("express");
const validate = require("../../../middleware/validate");
const requireTurnstile = require("../../../middleware/turnstile");
const { registerLimiter } = require("../../../middleware/security");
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

module.exports = router;
