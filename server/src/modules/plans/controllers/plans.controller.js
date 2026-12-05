const { ok } = require("../../../utils/response");
const plansService = require("../services/plans.service");

exports.list = async (req, res) => {
  res.set("Cache-Control", "public, max-age=300");
  return ok(res, await plansService.listPublicPlans());
};
