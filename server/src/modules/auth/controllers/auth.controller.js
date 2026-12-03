const authService = require("../services/auth.service");
const { ok, created, accepted, noContent } = require("../../../utils/response");
const sessionService = require("../services/session.service");
const passwordService = require("../services/password.service");
const googleService = require("../services/google.service");
const passkeyService = require("../services/passkey.service");

const clientContext = (req) => ({
  ip: req.ip,
  userAgent: req.get("user-agent")?.slice(0, 512),
});

const noStore = (res) => res.set("Cache-Control", "no-store");

exports.register = async (req, res) => {
  const result = await authService.createAccount(req.valid.body);
  return accepted(res, result);
};

exports.resendCode = async (req, res) => {
  const result = await authService.resendVerificationCode(req.valid.body);
  return accepted(res, result);
};

exports.verifyEmail = async (req, res) => {
  const { email, code, device } = req.valid.body;
  const user = await authService.verifyEmail({ email, code });
  const result = await sessionService.startSession(
    user,
    device,
    clientContext(req),
  );
  noStore(res);
  return ok(res, result);
};

exports.login = async (req, res) => {
  const result = await sessionService.login(req.valid.body, clientContext(req));
  noStore(res);
  return ok(res, result);
};

exports.refresh = async (req, res) => {
  const result = await sessionService.refresh(
    req.valid.body,
    clientContext(req),
  );
  noStore(res);
  return ok(res, result);
};

exports.logout = async (req, res) => {
  await sessionService.logout(req.valid.body);
  return noContent(res);
};

exports.me = async (req, res) =>
  ok(res, await sessionService.getMe(req.user.id));

exports.listSessions = async (req, res) =>
  ok(res, await sessionService.listSessions(req.user.id, req.user.sessionId));

exports.revokeSession = async (req, res) => {
  await sessionService.revokeSession(req.user.id, req.valid.params.id);
  return noContent(res);
};

exports.revokeOtherSessions = async (req, res) =>
  ok(
    res,
    await sessionService.revokeOtherSessions(req.user.id, req.user.sessionId),
  );

exports.forgotPassword = async (req, res) =>
  accepted(res, await passwordService.requestPasswordReset(req.valid.body));

exports.resetPassword = async (req, res) =>
  ok(
    res,
    await passwordService.resetPassword(req.valid.body, clientContext(req)),
  );

exports.changePassword = async (req, res) =>
  ok(
    res,
    await passwordService.changePassword(
      req.valid.body,
      req.user,
      clientContext(req),
    ),
  );

exports.google = async (req, res) => {
  const { device, ...grant } = req.valid.body;
  const { user, isNewUser } = await googleService.signInWithGoogle(grant);
  const result = await sessionService.startSession(
    user,
    device,
    clientContext(req),
    "GOOGLE",
  );
  noStore(res);
  return ok(res, { ...result, isNewUser });
};

exports.passkeyLoginOptions = async (req, res) => {
  const result = await passkeyService.startLogin();
  noStore(res);
  return ok(res, result);
};

exports.passkeyLoginVerify = async (req, res) => {
  const { device, ...assertion } = req.valid.body;
  const user = await passkeyService.finishLogin(assertion);
  const result = await sessionService.startSession(
    user,
    device,
    clientContext(req),
    "PASSKEY",
  );
  noStore(res);
  return ok(res, result);
};

exports.passkeyRegisterOptions = async (req, res) => {
  const result = await passkeyService.startRegistration(req.user.id);
  noStore(res);
  return ok(res, result);
};

exports.passkeyRegisterVerify = async (req, res) =>
  created(
    res,
    await passkeyService.finishRegistration(
      req.valid.body,
      req.user.id,
      clientContext(req),
    ),
  );

exports.listPasskeys = async (req, res) =>
  ok(res, await passkeyService.listPasskeys(req.user.id));

exports.deletePasskey = async (req, res) => {
  await passkeyService.deletePasskey(
    req.user.id,
    req.valid.params.id,
    clientContext(req),
  );
  return noContent(res);
};
