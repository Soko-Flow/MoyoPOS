const authService = require("../services/auth.service");
const {
  ok,
  created,
  accepted,
  noContent,
  paginated,
} = require("../../../utils/response");
const clientContext = require("../../../utils/clientContext");
const sessionService = require("../services/session.service");
const passwordService = require("../services/password.service");
const googleService = require("../services/google.service");
const passkeyService = require("../services/passkey.service");
const mfaService = require("../services/mfa.service");
const reauthService = require("../services/reauth.service");
const approvalService = require("../services/approval.service");
const securityService = require("../../security/security.service");
const accountService = require("../services/account.service");
const linkedAccountsService = require("../services/linked-accounts.service");
const authConfig = require("../auth.config");

async function signIn(req, res, user, device, authMethod, extra = {}) {
  noStore(res);
  const context = clientContext(req);
  const pending = await mfaService.startMfaLogin(user, authMethod, context);
  if (pending) return ok(res, { ...pending, ...extra });
  const result = await sessionService.startSession(
    user,
    device,
    context,
    authMethod,
  );
  return ok(res, { ...result, ...extra });
}

const noStore = (res) => res.set("Cache-Control", "no-store");

exports.register = async (req, res) => {
  const result = await authService.createAccount(
    req.valid.body,
    clientContext(req),
  );
  return accepted(res, result);
};

exports.resendCode = async (req, res) => {
  const result = await authService.resendVerificationCode(req.valid.body);
  return accepted(res, result);
};

exports.verifyEmail = async (req, res) => {
  const { email, code, device } = req.valid.body;
  const context = clientContext(req);
  const user = await authService.verifyEmail({ email, code }, context);
  const result = await sessionService.startSession(user, device, context);
  noStore(res);
  return ok(res, result);
};

exports.login = async (req, res) => {
  const { device, ...credentials } = req.valid.body;
  const user = await sessionService.checkCredentials(
    credentials,
    clientContext(req),
  );
  return await signIn(req, res, user, device, "PASSWORD");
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
  await sessionService.logout(req.valid.body, clientContext(req));
  return noContent(res);
};

exports.me = async (req, res) =>
  ok(res, await sessionService.getMe(req.user.id));

exports.updateMe = async (req, res) =>
  ok(res, await accountService.updateProfile(req.user.id, req.valid.body));

exports.listSessions = async (req, res) =>
  ok(res, await sessionService.listSessions(req.user.id, req.user.sessionId));

exports.revokeSession = async (req, res) => {
  await sessionService.revokeSession(
    req.user.id,
    req.valid.params.id,
    clientContext(req),
  );
  return noContent(res);
};

exports.revokeOtherSessions = async (req, res) =>
  ok(
    res,
    await sessionService.revokeOtherSessions(
      req.user.id,
      req.user.sessionId,
      clientContext(req),
    ),
  );

exports.forgotPassword = async (req, res) =>
  accepted(
    res,
    await passwordService.requestPasswordReset(
      req.valid.body,
      clientContext(req),
    ),
  );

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
  const { user, isNewUser } = await googleService.signInWithGoogle(
    grant,
    clientContext(req),
  );
  return await signIn(req, res, user, device, "GOOGLE", { isNewUser });
};

exports.passkeyLoginOptions = async (req, res) => {
  const result = await passkeyService.startLogin();
  noStore(res);
  return ok(res, result);
};

exports.passkeyLoginVerify = async (req, res) => {
  const { device, ...assertion } = req.valid.body;
  const context = clientContext(req);
  const user = await passkeyService.finishLogin(assertion, context);
  const result = await sessionService.startSession(
    user,
    device,
    context,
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

exports.mfaChallengeEmail = async (req, res) =>
  accepted(res, await mfaService.sendLoginEmailCode(req.valid.body));

exports.mfaVerify = async (req, res) => {
  const { device, ...attempt } = req.valid.body;
  const { user, authMethod, ...extra } = await mfaService.completeMfaLogin(
    attempt,
    clientContext(req),
  );
  const result = await sessionService.startSession(
    user,
    device,
    clientContext(req),
    authMethod,
    { mfaVerified: true },
  );
  noStore(res);
  return ok(res, { ...result, ...extra });
};

exports.mfaStatus = async (req, res) =>
  ok(res, await mfaService.getStatus(req.user.id));

exports.mfaAuthenticatorSetup = async (req, res) => {
  const result = await mfaService.setupAuthenticator(req.user.id);
  noStore(res);
  return ok(res, result);
};

exports.mfaAuthenticatorEnable = async (req, res) => {
  const result = await mfaService.enableAuthenticator(
    req.user.id,
    req.valid.body,
    clientContext(req),
  );
  noStore(res);
  return ok(res, result);
};

exports.mfaAuthenticatorDisable = async (req, res) =>
  ok(
    res,
    await mfaService.disableMethod(
      req.user.id,
      "AUTHENTICATOR_APP",
      req.valid.body,
      clientContext(req),
    ),
  );

exports.mfaEmailCode = async (req, res) =>
  accepted(res, await mfaService.sendSetupEmailCode(req.user.id));

exports.mfaEmailEnable = async (req, res) => {
  const result = await mfaService.enableEmail(
    req.user.id,
    req.valid.body,
    clientContext(req),
  );
  noStore(res);
  return ok(res, result);
};

exports.mfaEmailDisable = async (req, res) =>
  ok(
    res,
    await mfaService.disableMethod(
      req.user.id,
      "EMAIL_OTP",
      req.valid.body,
      clientContext(req),
    ),
  );

exports.mfaRecoveryCodes = async (req, res) => {
  const result = await mfaService.regenerateRecoveryCodes(
    req.user.id,
    req.valid.body,
    clientContext(req),
  );
  noStore(res);
  return ok(res, result);
};

exports.reauthMethods = async (req, res) => {
  const at = req.user.authenticatedAt;
  const fresh = Boolean(
    at && Date.now() - at.getTime() <= authConfig.reauthMaxAgeSeconds * 1000,
  );
  return ok(res, {
    methods: await reauthService.availableMethods(req.user.id),
    fresh,
  });
};

exports.listLinkedAccounts = async (req, res) =>
  ok(res, await linkedAccountsService.listLinkedAccounts(req.user.id));

exports.linkGoogle = async (req, res) =>
  created(
    res,
    await linkedAccountsService.linkGoogle(
      req.user.id,
      req.valid.body,
      clientContext(req),
    ),
  );

exports.unlinkAccount = async (req, res) => {
  await linkedAccountsService.unlinkAccount(
    req.user.id,
    req.valid.params.provider,
    clientContext(req),
  );
  return noContent(res);
};

exports.reauthEmailCode = async (req, res) =>
  accepted(res, await reauthService.sendEmailCode(req.user.id));

exports.reauthPasskeyOptions = async (req, res) => {
  const result = await reauthService.startPasskey(req.user.id);
  noStore(res);
  return ok(res, result);
};

exports.reauth = async (req, res) =>
  ok(
    res,
    await reauthService.reauthenticate(
      req.user,
      req.valid.body,
      clientContext(req),
    ),
  );

exports.activity = async (req, res) => {
  const { page, limit } = req.valid.query;
  const { items, total } = await securityService.listActivity(
    req.user.id,
    req.user.sessionId,
    { page, limit },
  );
  return paginated(res, items, { page, limit, total });
};

exports.deleteAccount = async (req, res) => {
  await accountService.deleteAccount(
    req.user.id,
    { by: "SELF" },
    clientContext(req),
  );
  return noContent(res);
};

exports.getApproval = async (req, res) =>
  ok(res, await approvalService.getApproval(req.user, req.valid.params.id));

exports.approvalPasskeyOptions = async (req, res) => {
  const result = await approvalService.passkeyOptions(
    req.user,
    req.valid.params.id,
  );
  noStore(res);
  return ok(res, result);
};

exports.approve = async (req, res) =>
  ok(
    res,
    await approvalService.approve(
      req.user,
      req.valid.params.id,
      req.valid.body,
      clientContext(req),
    ),
  );
