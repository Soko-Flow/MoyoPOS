const express = require("express");
const { webhookLimiter } = require("../../middleware/security");
const controller = require("./marketing.controller");

const router = express.Router();

router.post(
  "/ses",
  webhookLimiter,
  express.text({ type: "*/*", limit: "256kb" }),
  controller.sesWebhook,
);

module.exports = router;
