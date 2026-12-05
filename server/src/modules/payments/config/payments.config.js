const env = require("../../../config/env");
const { AppError } = require("../../../errors");

// Dashboard callback field → payment kind. Checkout callbacks are acknowledged only.
const CALLBACK_KINDS = Object.freeze({
  deposits: "DEPOSIT",
  payouts: "PAYOUT",
  refunds: "REFUND",
  checkouts: null,
});

const notConfigured = (missing) =>
  new AppError("Payments are not configured", {
    statusCode: 503,
    code: "PAYMENTS_NOT_CONFIGURED",
    details: { missing },
  });

function encryptionKey() {
  const key = env.PAYMENTS_ENCRYPTION_KEY
    ? Buffer.from(env.PAYMENTS_ENCRYPTION_KEY, "base64")
    : null;
  if (!key || key.length !== 32)
    throw notConfigured(["PAYMENTS_ENCRYPTION_KEY"]);
  return key;
}

function callbackBase() {
  return env.PUBLIC_API_URL
    ? `${env.PUBLIC_API_URL.replace(/\/+$/, "")}/api/v1/webhooks/pawapay`
    : null;
}

// What goes in the pawaPay Dashboard's callback fields.
// scope: "platform" for Moyo's own account, otherwise the PawapayAccount id.
function callbackUrls(scope) {
  const base = callbackBase();
  if (!base) return null;
  return Object.fromEntries(
    Object.keys(CALLBACK_KINDS).map((kind) => [
      kind,
      `${base}/${scope}/${kind}`,
    ]),
  );
}

// The host pawaPay signed ("@authority"), even behind ngrok or a proxy.
function callbackAuthority(req) {
  return env.PUBLIC_API_URL
    ? new URL(env.PUBLIC_API_URL).host
    : req.get("host");
}

const platformEnvironment = () => env.PAWAPAY_ENVIRONMENT.toUpperCase();
const environmentName = (environment) => environment.toLowerCase();

module.exports = {
  CALLBACK_KINDS,
  encryptionKey,
  callbackUrls,
  callbackAuthority,
  platformEnvironment,
  environmentName,
};
