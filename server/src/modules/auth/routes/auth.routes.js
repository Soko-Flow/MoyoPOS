const { Router } = require("express");
const validate = require("../../../middleware/validate");
const requireTurnstile = require("../../../middleware/turnstile");
const {
  authLimiter,
  registerLimiter,
  userLimiter,
  passwordChangeLimiter,
  mfaLimiter,
  reauthLimiter,
} = require("../../../middleware/security");
const schema = require("../auth.schema");
const controller = require("../controllers/auth.controller");
const authenticate = require("../../../middleware/authenticate");
const requireRecentAuth = require("../../../middleware/requireRecentAuth");

const router = Router();

router.post(
  "/register",
  registerLimiter,
  requireTurnstile,
  validate(schema.register),
  controller.register,
);

router.post(
  "/resend-code",
  registerLimiter,
  requireTurnstile,
  validate(schema.resendCode),
  controller.resendCode,
);

router.post(
  "/verify-email",
  authLimiter,
  validate(schema.verifyEmail),
  controller.verifyEmail,
);

router.post("/login", authLimiter, validate(schema.login), controller.login);
router.post("/refresh", validate(schema.refresh), controller.refresh);
router.post("/logout", validate(schema.logout), controller.logout);

router.get("/me", authenticate, userLimiter, controller.me);
router.patch(
  "/me",
  authenticate,
  userLimiter,
  validate(schema.updateMe),
  controller.updateMe,
);
router.get("/sessions", authenticate, userLimiter, controller.listSessions);
router.delete(
  "/sessions",
  authenticate,
  userLimiter,
  requireRecentAuth(),
  controller.revokeOtherSessions,
);
router.delete(
  "/sessions/:id",
  authenticate,
  userLimiter,
  validate(schema.sessionParams),
  controller.revokeSession,
);

router.post(
  "/forgot-password",
  registerLimiter,
  requireTurnstile,
  validate(schema.forgotPassword),
  controller.forgotPassword,
);
router.post(
  "/reset-password",
  authLimiter,
  validate(schema.resetPassword),
  controller.resetPassword,
);
router.post(
  "/change-password",
  authenticate,
  passwordChangeLimiter,
  validate(schema.changePassword),
  controller.changePassword,
);

router.post("/google", authLimiter, validate(schema.google), controller.google);

router.post(
  "/passkeys/login/options",
  authLimiter,
  controller.passkeyLoginOptions,
);
router.post(
  "/passkeys/login/verify",
  authLimiter,
  validate(schema.passkeyLoginVerify),
  controller.passkeyLoginVerify,
);

router.get("/passkeys", authenticate, userLimiter, controller.listPasskeys);
router.post(
  "/passkeys/register/options",
  authenticate,
  userLimiter,
  requireRecentAuth(),
  controller.passkeyRegisterOptions,
);
router.post(
  "/passkeys/register/verify",
  authenticate,
  userLimiter,
  validate(schema.passkeyRegisterVerify),
  controller.passkeyRegisterVerify,
);
router.delete(
  "/passkeys/:id",
  authenticate,
  userLimiter,
  requireRecentAuth(),
  validate(schema.passkeyParams),
  controller.deletePasskey,
);

router.post(
  "/mfa/challenge/email",
  registerLimiter,
  validate(schema.mfaChallengeEmail),
  controller.mfaChallengeEmail,
);
router.post(
  "/mfa/challenge/verify",
  authLimiter,
  validate(schema.mfaVerify),
  controller.mfaVerify,
);

router.get("/mfa", authenticate, userLimiter, controller.mfaStatus);
router.post(
  "/mfa/authenticator/setup",
  authenticate,
  userLimiter,
  requireRecentAuth(),
  controller.mfaAuthenticatorSetup,
);
router.post(
  "/mfa/authenticator/enable",
  authenticate,
  mfaLimiter,
  validate(schema.mfaEnable),
  controller.mfaAuthenticatorEnable,
);
router.post(
  "/mfa/authenticator/disable",
  authenticate,
  mfaLimiter,
  validate(schema.mfaProof),
  controller.mfaAuthenticatorDisable,
);
router.post(
  "/mfa/email/code",
  authenticate,
  userLimiter,
  controller.mfaEmailCode,
);
router.post(
  "/mfa/email/enable",
  authenticate,
  mfaLimiter,
  requireRecentAuth(),
  validate(schema.mfaEnable),
  controller.mfaEmailEnable,
);
router.post(
  "/mfa/email/disable",
  authenticate,
  mfaLimiter,
  validate(schema.mfaProof),
  controller.mfaEmailDisable,
);
router.post(
  "/mfa/recovery-codes",
  authenticate,
  mfaLimiter,
  validate(schema.mfaProof),
  controller.mfaRecoveryCodes,
);

router.get("/reauth", authenticate, userLimiter, controller.reauthMethods);
router.post(
  "/reauth/email",
  authenticate,
  userLimiter,
  controller.reauthEmailCode,
);
router.post(
  "/reauth/passkey/options",
  authenticate,
  userLimiter,
  controller.reauthPasskeyOptions,
);
router.post(
  "/reauth",
  authenticate,
  reauthLimiter,
  validate(schema.reauth),
  controller.reauth,
);

router.get(
  "/linked-accounts",
  authenticate,
  userLimiter,
  controller.listLinkedAccounts,
);
router.post(
  "/linked-accounts/google",
  authenticate,
  userLimiter,
  requireRecentAuth(),
  validate(schema.linkGoogle),
  controller.linkGoogle,
);
router.delete(
  "/linked-accounts/:provider",
  authenticate,
  userLimiter,
  requireRecentAuth(),
  validate(schema.linkedAccountParams),
  controller.unlinkAccount,
);

router.delete(
  "/account",
  authenticate,
  userLimiter,
  requireRecentAuth(),
  validate(schema.deleteAccount),
  controller.deleteAccount,
);

router.get(
  "/activity",
  authenticate,
  userLimiter,
  validate(schema.activity),
  controller.activity,
);

router.get(
  "/approvals/:id",
  authenticate,
  userLimiter,
  validate(schema.approvalParams),
  controller.getApproval,
);
router.post(
  "/approvals/:id/passkey/options",
  authenticate,
  userLimiter,
  validate(schema.approvalParams),
  controller.approvalPasskeyOptions,
);
router.post(
  "/approvals/:id/approve",
  authenticate,
  mfaLimiter,
  validate(schema.approve),
  controller.approve,
);

module.exports = router;
