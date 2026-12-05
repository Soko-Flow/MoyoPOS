const crypto = require("node:crypto");
const { AppError } = require("../../errors");
const logger = require("../logger").child({ module: "pawapay" });
const { signRequest } = require("./signatures");

const BASE_URLS = Object.freeze({
  sandbox: "https://api.sandbox.pawapay.io",
  production: "https://api.pawapay.io",
});
const CONTENT_TYPE = "application/json; charset=UTF-8";
const DEFAULT_TIMEOUT_MS = 15_000;
const MAX_BULK_PAYOUTS = 20;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

class PawapayError extends AppError {
  constructor(
    message,
    { code, httpStatus, failureCode, outcomeUnknown = false, cause } = {},
  ) {
    super(message, { statusCode: 502, code, cause });
    this.httpStatus = httpStatus;
    this.failureCode = failureCode;
    this.outcomeUnknown = outcomeUnknown;
  }
}

function idPath(prefix, id) {
  if (typeof id !== "string" || !UUID.test(id))
    throw new TypeError(`Expected a UUID, got ${String(id)}`);
  return `${prefix}/${id}`;
}

function signingKey(key) {
  const object =
    key instanceof crypto.KeyObject ? key : crypto.createPrivateKey(key);
  if (
    object.type !== "private" ||
    object.asymmetricKeyType !== "ec" ||
    object.asymmetricKeyDetails?.namedCurve !== "prime256v1"
  )
    throw new TypeError(
      "The pawaPay signing key must be an EC P-256 private key",
    );
  return object;
}

const found = (data) => {
  if (data?.status === "NOT_FOUND") return null;
  if (data?.status === "FOUND") return data.data;
  return data;
};

function createClient({
  environment,
  apiToken,
  signingKeyId,
  signingPrivateKey,
  timeoutMs = DEFAULT_TIMEOUT_MS,
}) {
  const baseUrl = BASE_URLS[environment];
  if (!baseUrl)
    throw new TypeError(`Unknown pawaPay environment: ${environment}`);
  if (typeof apiToken !== "string" || !apiToken)
    throw new TypeError("A pawaPay API token is required");
  if (Boolean(signingKeyId) !== Boolean(signingPrivateKey))
    throw new TypeError(
      "Set both the signing key id and the private key, or neither",
    );
  const privateKey = signingPrivateKey ? signingKey(signingPrivateKey) : null;

  async function request(method, path, { query, body } = {}) {
    const url = new URL(path, baseUrl);
    for (const [name, value] of Object.entries(query ?? {}))
      if (value !== undefined && value !== null)
        url.searchParams.set(name, String(value));

    const payload = body === undefined ? undefined : JSON.stringify(body);
    const headers = {
      Accept: "application/json",
      Authorization: `Bearer ${apiToken}`,
    };
    if (payload !== undefined) headers["Content-Type"] = CONTENT_TYPE;
    if (privateKey)
      Object.assign(
        headers,
        signRequest({
          method,
          url,
          body: payload,
          contentType: CONTENT_TYPE,
          keyId: signingKeyId,
          privateKey,
        }),
      );

    const writes = method !== "GET";
    const started = Date.now();
    let res;
    let text;
    try {
      res = await fetch(url, {
        method,
        headers,
        body: payload,
        redirect: "error",
        signal: AbortSignal.timeout(timeoutMs),
      });
      text = await res.text();
    } catch (err) {
      logger.warn(
        { err, method, path: url.pathname },
        "pawaPay request failed",
      );
      throw new PawapayError("Could not reach pawaPay", {
        code: "PAWAPAY_UNAVAILABLE",
        outcomeUnknown: writes,
        cause: err,
      });
    }

    let data = null;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = undefined;
      }
    }
    const failureCode = data?.failureReason?.failureCode;
    const log = {
      method,
      path: url.pathname,
      status: res.status,
      ms: Date.now() - started,
      failureCode,
    };
    if (res.ok) logger.debug(log, "pawaPay request");
    else logger.warn(log, "pawaPay request failed");

    if (res.status === 401 || res.status === 403)
      throw new PawapayError(
        "pawaPay refused the token, the signature or this server's IP address",
        { code: "PAWAPAY_AUTH_FAILED", httpStatus: res.status, failureCode },
      );
    if (res.status === 429 || res.status >= 500)
      throw new PawapayError("pawaPay is unavailable", {
        code: "PAWAPAY_UNAVAILABLE",
        httpStatus: res.status,
        outcomeUnknown: writes && res.status !== 429,
      });

    if (data?.status === "REJECTED" && data.failureReason) return data;
    if (!res.ok)
      throw new PawapayError("pawaPay rejected the request", {
        code: "PAWAPAY_REQUEST_REJECTED",
        httpStatus: res.status,
        failureCode,
      });
    if (data === undefined)
      throw new PawapayError("pawaPay sent an unreadable response", {
        code: "PAWAPAY_BAD_RESPONSE",
        httpStatus: res.status,
        outcomeUnknown: writes,
      });
    return data;
  }

  return Object.freeze({
    environment,
    signsRequests: Boolean(privateKey),
    request,

    async initiateDeposit(deposit) {
      return await request("POST", "/v2/deposits", { body: deposit });
    },
    async getDeposit(depositId) {
      return found(await request("GET", idPath("/v2/deposits", depositId)));
    },
    async resendDepositCallback(depositId) {
      return await request(
        "POST",
        idPath("/v2/deposits/resend-callback", depositId),
      );
    },

    async initiatePayout(payout) {
      return await request("POST", "/v2/payouts", { body: payout });
    },
    async initiateBulkPayouts(payouts) {
      if (
        !Array.isArray(payouts) ||
        payouts.length === 0 ||
        payouts.length > MAX_BULK_PAYOUTS
      )
        throw new RangeError(`Send 1 to ${MAX_BULK_PAYOUTS} payouts at a time`);
      return await request("POST", "/v2/payouts/bulk", { body: payouts });
    },
    async getPayout(payoutId) {
      return found(await request("GET", idPath("/v2/payouts", payoutId)));
    },
    async resendPayoutCallback(payoutId) {
      return await request(
        "POST",
        idPath("/v2/payouts/resend-callback", payoutId),
      );
    },
    async cancelEnqueuedPayout(payoutId) {
      return await request(
        "POST",
        idPath("/v2/payouts/fail-enqueued", payoutId),
      );
    },

    async initiateRefund(refund) {
      return await request("POST", "/v2/refunds", { body: refund });
    },
    async getRefund(refundId) {
      return found(await request("GET", idPath("/v2/refunds", refundId)));
    },
    async resendRefundCallback(refundId) {
      return await request(
        "POST",
        idPath("/v2/refunds/resend-callback", refundId),
      );
    },

    async createCheckout(checkout) {
      return await request("POST", "/v2/checkouts", { body: checkout });
    },
    async getCheckout(checkoutId) {
      return found(await request("GET", idPath("/v2/checkouts", checkoutId)));
    },

    async walletBalances(country) {
      return await request("GET", "/v2/wallet-balances", {
        query: { country },
      });
    },
    async requestStatement(statement) {
      return await request("POST", "/v2/statements", { body: statement });
    },

    async activeConfiguration({ country, operationType } = {}) {
      return await request("GET", "/v2/active-conf", {
        query: { country, operationType },
      });
    },
    
    async availability({ country, operationType } = {}) {
      return await request("GET", "/v2/availability", {
        query: { country, operationType },
      });
    },
    async predictProvider(phoneNumber) {
      return await request("POST", "/v2/predict-provider", {
        body: { phoneNumber },
      });
    },
    async publicKeys() {
      return await request("GET", "/v2/public-key/http");
    },
  });
}

module.exports = { BASE_URLS, PawapayError, createClient };
