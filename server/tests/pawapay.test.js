require("./helpers/setup");

const { describe, it, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const pawapay = require("../src/lib/pawapay");
const publicKeys = require("../src/lib/pawapay/publicKeys");
const {
  signRequest,
  verifySignature,
  contentDigest,
} = require("../src/lib/pawapay/signatures");

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
  publicKeys.clear();
});

const DEPOSIT_ID = "f4401bd2-1568-4140-bf2d-eb77d2b2b639";
const newKeys = () => crypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
const lower = (headers) =>
  Object.fromEntries(
    Object.entries(headers).map(([name, value]) => [name.toLowerCase(), value]),
  );
const client = (options = {}) =>
  pawapay.createClient({
    environment: "sandbox",
    apiToken: "test-token",
    ...options,
  });

function stubFetch(handler) {
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init });
    const { status = 200, body } = await handler(String(url), init);
    return new Response(body === undefined ? null : JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    });
  };
  return calls;
}

describe("amounts and fields", () => {
  it("formats amounts the way pawaPay expects", () => {
    assert.equal(pawapay.formatAmount("15.50"), "15.5");
    assert.equal(pawapay.formatAmount("100.00"), "100");
    assert.equal(pawapay.formatAmount(2500), "2500");
    assert.equal(pawapay.formatAmount("0.0015"), "0.0015");
    for (const bad of ["12.34567", "-1", "0", "0.00", "007", "1e3", 1.5, null])
      assert.throws(() => pawapay.formatAmount(bad), RangeError);
  });

  it("converts minor units", () => {
    assert.equal(pawapay.minorToAmount(1000, 2), "10");
    assert.equal(pawapay.minorToAmount(1050, 2), "10.5");
    assert.equal(pawapay.minorToAmount(5, 2), "0.05");
    assert.equal(pawapay.minorToAmount(5000, 0), "5000");
    assert.throws(() => pawapay.minorToAmount(1.5, 2), RangeError);
    assert.throws(() => pawapay.minorToAmount(-5, 2), RangeError);
  });

  it("cleans customer messages", () => {
    assert.equal(pawapay.customerMessage("Abonnement Moyo"), "Abonnement Moyo");
    assert.equal(pawapay.customerMessage("Café #12"), "Cafe 12");
    assert.ok(
      pawapay.customerMessage("Abonnement MoyoPOS Business").length <= 22,
    );
    assert.throws(() => pawapay.customerMessage("!!"), RangeError);
  });

  it("builds metadata and phone numbers", () => {
    assert.deepEqual(
      pawapay.toMetadata({ subscriptionId: "abc", companyId: undefined }),
      [{ subscriptionId: "abc" }],
    );
    assert.equal(pawapay.normalizeMsisdn("+243 970-000-000"), "243970000000");
    assert.throws(() => pawapay.normalizeMsisdn("0970000000"), RangeError);
  });
});

describe("request signatures", () => {
  const url = new URL("https://api.sandbox.pawapay.io/v2/deposits");
  const body = JSON.stringify({ depositId: DEPOSIT_ID, amount: "15" });
  const contentType = "application/json; charset=UTF-8";
  const now = Date.UTC(2026, 11, 5, 12);

  function signed(keys, overrides = {}) {
    const headers = signRequest({
      method: "POST",
      url,
      body,
      contentType,
      keyId: "K1",
      privateKey: keys.privateKey,
      now,
    });
    return {
      method: "POST",
      authority: url.host,
      path: url.pathname,
      headers: lower({ ...headers, "Content-Type": contentType }),
      body: Buffer.from(body),
      publicKey: (id) => Promise.resolve(id === "K1" ? keys.publicKey : null),
      now,
      ...overrides,
    };
  }

  it("covers the components pawaPay documents", () => {
    const { headers } = signed(newKeys());
    assert.match(
      headers["signature-input"],
      /^sig-pp=\("@method" "@authority" "@path" "signature-date" "content-digest" "content-type"\);alg="ecdsa-p256-sha256";keyid="K1";created=(\d+);expires=(\d+)$/,
    );
    const [, created, expires] = headers["signature-input"].match(
      /created=(\d+);expires=(\d+)/,
    );
    assert.equal(Number(expires) - Number(created), 60);
    const sha = crypto.createHash("sha512").update(body).digest("base64");
    assert.equal(headers["content-digest"], `sha-512=:${sha}:`);
    assert.equal(contentDigest(body), headers["content-digest"]);
    assert.equal(headers["signature-date"], new Date(now).toISOString());
  });

  it("verifies its own signature", async () => {
    assert.deepEqual(await verifySignature(signed(newKeys())), {
      valid: true,
      keyId: "K1",
    });
  });

  it("rejects changes, other keys and old signatures", async () => {
    const keys = newKeys();
    const base = signed(keys);
    assert.equal(
      (await verifySignature({ ...base, body: Buffer.from(`${body} `) }))
        .reason,
      "digest",
    );
    assert.equal(
      (await verifySignature({ ...base, path: "/v2/payouts" })).reason,
      "signature",
    );
    const other = newKeys();
    assert.equal(
      (
        await verifySignature({
          ...base,
          publicKey: () => Promise.resolve(other.publicKey),
        })
      ).reason,
      "signature",
    );
    assert.equal(
      (await verifySignature({ ...base, now: now + 10 * 60 * 1000 })).reason,
      "expired",
    );
  });

  it("signs the query of a GET and skips the digest", () => {
    const headers = signRequest({
      method: "GET",
      url: new URL("https://api.sandbox.pawapay.io/v2/active-conf?country=COD"),
      keyId: "K1",
      privateKey: newKeys().privateKey,
      now,
    });
    assert.match(
      headers["Signature-Input"],
      /^sig-pp=\("@method" "@authority" "@path" "@query" "signature-date"\);/,
    );
    assert.equal(headers["Content-Digest"], undefined);
  });
});

describe("client", () => {
  it("refuses bad settings", () => {
    assert.throws(
      () => pawapay.createClient({ environment: "live", apiToken: "t" }),
      /environment/,
    );
    assert.throws(
      () => pawapay.createClient({ environment: "sandbox", apiToken: "" }),
      /token/,
    );
    const rsa = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
    assert.throws(
      () => client({ signingKeyId: "K1", signingPrivateKey: rsa.privateKey }),
      /P-256/,
    );
    assert.throws(() => client({ signingKeyId: "K1" }), /both/);
  });

  it("sends a signed deposit", async () => {
    const keys = newKeys();
    const calls = stubFetch(() => ({
      body: { depositId: DEPOSIT_ID, status: "ACCEPTED" },
    }));
    const deposit = {
      depositId: DEPOSIT_ID,
      amount: "15",
      currency: "CDF",
      payer: {
        type: "MMO",
        accountDetails: {
          phoneNumber: "243970000000",
          provider: "VODACOM_MPESA_COD",
        },
      },
    };
    const result = await client({
      signingKeyId: "K1",
      signingPrivateKey: keys.privateKey.export({
        type: "pkcs8",
        format: "pem",
      }),
    }).initiateDeposit(deposit);

    assert.equal(result.status, "ACCEPTED");
    const [{ url, init }] = calls;
    assert.equal(url, "https://api.sandbox.pawapay.io/v2/deposits");
    assert.equal(init.method, "POST");
    assert.equal(init.headers.Authorization, "Bearer test-token");
    assert.deepEqual(JSON.parse(init.body), deposit);
    const check = await verifySignature({
      method: "POST",
      authority: "api.sandbox.pawapay.io",
      path: "/v2/deposits",
      headers: lower(init.headers),
      body: Buffer.from(init.body),
      publicKey: () => Promise.resolve(keys.publicKey),
    });
    assert.equal(check.valid, true);
  });

  it("leaves requests unsigned without a key and adds query parameters", async () => {
    const calls = stubFetch(() => ({ body: { balances: [] } }));
    await client().walletBalances("COD");
    assert.equal(
      calls[0].url,
      "https://api.sandbox.pawapay.io/v2/wallet-balances?country=COD",
    );
    assert.equal(calls[0].init.headers.Signature, undefined);
  });

  it("reads deposit status", async () => {
    stubFetch(() => ({
      body: {
        status: "FOUND",
        data: { depositId: DEPOSIT_ID, status: "COMPLETED" },
      },
    }));
    assert.equal((await client().getDeposit(DEPOSIT_ID)).status, "COMPLETED");
    stubFetch(() => ({ body: { status: "NOT_FOUND" } }));
    assert.equal(await client().getDeposit(DEPOSIT_ID), null);
  });

  it("returns a rejection instead of throwing", async () => {
    stubFetch(() => ({
      status: 400,
      body: {
        depositId: DEPOSIT_ID,
        status: "REJECTED",
        failureReason: {
          failureCode: "INVALID_AMOUNT",
          failureMessage: "Bad amount",
        },
      },
    }));
    const result = await client().initiateDeposit({ depositId: DEPOSIT_ID });
    assert.equal(result.failureReason.failureCode, "INVALID_AMOUNT");
  });

  it("maps failures", async () => {
    stubFetch(() => ({ status: 401, body: {} }));
    await assert.rejects(client().walletBalances(), {
      code: "PAWAPAY_AUTH_FAILED",
    });

    stubFetch(() => ({ status: 503 }));
    await assert.rejects(client().initiatePayout({}), {
      code: "PAWAPAY_UNAVAILABLE",
      outcomeUnknown: true,
    });
    await assert.rejects(client().walletBalances(), {
      code: "PAWAPAY_UNAVAILABLE",
      outcomeUnknown: false,
    });

    globalThis.fetch = () => Promise.reject(new TypeError("fetch failed"));
    await assert.rejects(client().initiateRefund({}), {
      code: "PAWAPAY_UNAVAILABLE",
      outcomeUnknown: true,
    });
  });

  it("checks ids and bulk size before calling pawaPay", async () => {
    const calls = stubFetch(() => ({ body: {} }));
    await assert.rejects(client().getPayout("../wallet-balances"), TypeError);
    await assert.rejects(client().initiateBulkPayouts([]), RangeError);
    await assert.rejects(
      client().initiateBulkPayouts(Array(21).fill({})),
      RangeError,
    );
    assert.equal(calls.length, 0);
  });

  it("needs a token for Moyo's own account", () => {
    assert.throws(() => pawapay.platform(), {
      code: "PAYMENTS_NOT_CONFIGURED",
    });
  });
});

describe("callbacks", () => {
  const callbackUrl = new URL(
    "https://api.moyopos.com/api/v1/webhooks/pawapay",
  );
  const body = JSON.stringify({ depositId: DEPOSIT_ID, status: "COMPLETED" });

  function callback(keys, keyId = "HTTP_EC_P256_KEY:1") {
    const headers = signRequest({
      method: "POST",
      url: callbackUrl,
      body,
      contentType: "application/json",
      keyId,
      privateKey: keys.privateKey,
    });
    return {
      method: "POST",
      authority: callbackUrl.host,
      path: callbackUrl.pathname,
      headers: lower({ ...headers, "Content-Type": "application/json" }),
      body: Buffer.from(body),
    };
  }
  const keyList = (keys) => [
    {
      id: "HTTP_EC_P256_KEY:1",
      key: keys.publicKey.export({ type: "spki", format: "pem" }),
    },
  ];

  it("accepts a callback signed with a pawaPay key and caches the keys", async () => {
    const keys = newKeys();
    const calls = stubFetch(() => ({ body: keyList(keys) }));
    const c = client();
    assert.deepEqual(
      await pawapay.verifyCallback(callback(keys), { client: c }),
      {
        valid: true,
        keyId: "HTTP_EC_P256_KEY:1",
        signed: true,
      },
    );
    await pawapay.verifyCallback(callback(keys), { client: c });
    assert.equal(calls.length, 1);
    assert.match(calls[0].url, /\/v2\/public-key\/http$/);
  });

  it("rejects an unknown key without fetching the keys every time", async () => {
    const keys = newKeys();
    const calls = stubFetch(() => ({ body: keyList(keys) }));
    const c = client();
    const first = await pawapay.verifyCallback(callback(keys, "OTHER"), {
      client: c,
    });
    assert.equal(first.reason, "unknown_key");
    await pawapay.verifyCallback(callback(keys, "OTHER"), { client: c });
    assert.equal(calls.length, 1);
  });

  it("rejects a forged callback", async () => {
    stubFetch(() => ({ body: keyList(newKeys()) }));
    const result = await pawapay.verifyCallback(callback(newKeys()), {
      client: client(),
    });
    assert.equal(result.reason, "signature");
  });

  it("handles unsigned callbacks", async () => {
    const plain = {
      method: "POST",
      authority: "api.moyopos.com",
      path: "/api/v1/webhooks/pawapay",
      headers: { "content-type": "application/json" },
      body: Buffer.from(body),
    };
    assert.deepEqual(
      await pawapay.verifyCallback(plain, {
        client: client(),
        requireSignature: true,
      }),
      { valid: false, signed: false, reason: "unsigned" },
    );
    assert.deepEqual(
      await pawapay.verifyCallback(plain, {
        client: client(),
        requireSignature: false,
      }),
      { valid: true, signed: false },
    );
  });

  it("knows pawaPay's callback addresses", () => {
    assert.equal(pawapay.isCallbackIp("::ffff:3.64.89.224", "sandbox"), true);
    assert.equal(pawapay.isCallbackIp("3.64.89.224", "production"), false);
    assert.equal(pawapay.isCallbackIp("18.192.208.15", "production"), true);
  });
});
