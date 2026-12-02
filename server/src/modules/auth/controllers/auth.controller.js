const authService = require("../services/auth.service");
const { ok, accepted } = require("../../../utils/response");

exports.register = async (req, res) => {
  const result = await authService.createAccount(req.valid.body);
  return accepted(res, result);
};

exports.resendCode = async (req, res) => {
  const result = await authService.resendVerificationCode(req.valid.body);
  return accepted(res, result);
};

exports.verifyEmail = async (req, res) => {
  const result = await authService.verifyEmail(req.valid.body);
  return ok(res, result);
};
