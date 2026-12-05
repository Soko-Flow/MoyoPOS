const express = require("express");
const validate = require("../../../middleware/validate");
const { webhookLimiter } = require("../../../middleware/security");
const schema = require("../validations/payments.schema");
const controller = require("../controllers/webhooks.controller");

const router = express.Router();

router.post(
  "/:scope/:kind",
  webhookLimiter,
  validate(schema.callback),
  controller.pawapayCallback,
);

module.exports = router;
