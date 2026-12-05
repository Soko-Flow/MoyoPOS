const { Router } = require("express");
const validate = require("../../middleware/validate");
const schema = require("./marketing.schema");
const controller = require("./marketing.controller");

const router = Router();

router.get(
  "/unsubscribe/:token",
  validate(schema.unsubscribe),
  controller.unsubscribePage,
);
router.post(
  "/unsubscribe/:token",
  validate(schema.unsubscribe),
  controller.unsubscribe,
);

module.exports = router;
