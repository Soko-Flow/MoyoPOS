const express = require("express");
const controller = require("./marketing.controller");

const router = express.Router();

router.post(
  "/ses",
  express.text({ type: "*/*", limit: "256kb" }),
  controller.sesWebhook,
);

module.exports = router;
