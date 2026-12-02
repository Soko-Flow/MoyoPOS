const authService = require("../services/auth.service");
const { accepted } = require("../../../utils/response");

exports.register = async (req, res) => {
  const result = await authService.createAccount(req.valid.body);
  return accepted(res, result);
};
