const { ok } = require("../../utils/response");
const env = require("../../config/env");

exports.info = (req, res) => {
  ok(res, {
    name: "MarketFlow API",
    version: "v1",
    environment: env.NODE_ENV,
    time: new Date().toISOString(),
  });
};
