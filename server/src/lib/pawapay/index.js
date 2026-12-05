const env = require("../../config/env");
const { AppError } = require("../../errors");
const { BASE_URLS, PawapayError, createClient } = require("./client");
const { verifySignature } = require("./signatures");
const publicKeys = require("./publicKeys");
const format = require("./format");

// https://docs.pawapay.io/v2/docs/what_to_know
const CALLBACK_IPS = Object.freeze({
  sandbox: Object.freeze(["3.64.89.224"]),
  production: Object.freeze([
    "18.192.208.15",
    "18.195.113.136",
    "3.72.212.107",
    "54.73.125.42",
    "54.155.38.214",
    "54.73.130.113",
  ]),
});

const readPem = (value) =>
  value.includes("-----BEGIN")
    ? value.replace(/\\n/g, "\n")
    : Buffer.from(value, "base64").toString("utf8");

let platformClient = null;

const pawapay = {
  ...format,
  BASE_URLS,
  CALLBACK_IPS,
  PawapayError,
  createClient,
  platform() {
    if (!env.PAWAPAY_API_TOKEN)
      throw new AppError("Payments are not configured", {
        statusCode: 503,
        code: "PAYMENTS_NOT_CONFIGURED",
      });
    platformClient ??= createClient({
      environment: env.PAWAPAY_ENVIRONMENT,
      apiToken: env.PAWAPAY_API_TOKEN,
      signingKeyId: env.PAWAPAY_SIGNING_KEY_ID,
      signingPrivateKey:
        env.PAWAPAY_SIGNING_PRIVATE_KEY &&
        readPem(env.PAWAPAY_SIGNING_PRIVATE_KEY),
    });
    return platformClient;
  },

  isCallbackIp(ip, environment = env.PAWAPAY_ENVIRONMENT) {
    const address =
      typeof ip === "string" && ip.startsWith("::ffff:") ? ip.slice(7) : ip;
    return CALLBACK_IPS[environment]?.includes(address) ?? false;
  },

  async verifyCallback(
    request,
    { client, requireSignature = env.PAWAPAY_REQUIRE_SIGNED_CALLBACKS } = {},
  ) {
    const { headers } = request;
    if (!headers.signature && !headers["signature-input"])
      return requireSignature
        ? { valid: false, signed: false, reason: "unsigned" }
        : { valid: true, signed: false };

    const keysFrom = client ?? pawapay.platform();
    const result = await verifySignature({
      ...request,
      publicKey: (keyId) => publicKeys.publicKey(keysFrom, keyId),
    });
    return { ...result, signed: true };
  },
};

module.exports = pawapay;
