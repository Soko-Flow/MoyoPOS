require("./helpers/setup");
process.env.TURNSTILE_SECRET_KEY = "1x0000000000000000000000000000000AA";

const { describe, it, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const request = require("supertest");
const requestId = require("../src/middleware/requestId");
const httpLogger = require("../src/middleware/httpLogger");
const errorHandler = require("../src/middleware/errorHandler");
const requireTurnstile = require("../src/middleware/turnstile");

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

function stubFetch(payload, calls = []) {
  globalThis.fetch = (url, init) => {
    calls.push({ url, init });
    return Promise.resolve({ json: () => Promise.resolve(payload) });
  };
  return calls;
}

const app = express();
app.use(requestId);
app.use(httpLogger);
app.post("/login", requireTurnstile, (req, res) => res.json({ data: "ok" }));
app.use(errorHandler);

describe("requireTurnstile", () => {
  it("rejects a request without a token, without calling Cloudflare", async () => {
    const calls = stubFetch({ success: true });
    const res = await request(app).post("/login");

    assert.equal(res.status, 403);
    assert.equal(res.body.error.code, "TURNSTILE_REQUIRED");
    assert.equal(calls.length, 0);
  });

  it("allows a valid token and sends the right fields", async () => {
    const calls = stubFetch({ success: true });
    const res = await request(app)
      .post("/login")
      .set("X-Turnstile-Token", "token-123");

    assert.equal(res.status, 200);
    assert.equal(calls.length, 1);
    assert.equal(
      calls[0].url,
      "https://challenges.cloudflare.com/turnstile/v0/siteverify",
    );
    assert.equal(calls[0].init.body.get("response"), "token-123");
    assert.equal(
      calls[0].init.body.get("secret"),
      process.env.TURNSTILE_SECRET_KEY,
    );
  });

  it("rejects a token Cloudflare refuses", async () => {
    stubFetch({ success: false, "error-codes": ["invalid-input-response"] });
    const res = await request(app)
      .post("/login")
      .set("X-Turnstile-Token", "bad");

    assert.equal(res.status, 403);
    assert.equal(res.body.error.code, "TURNSTILE_FAILED");
  });

  it("fails closed when Cloudflare cannot be reached", async () => {
    globalThis.fetch = () => Promise.reject(new Error("network down"));
    const res = await request(app).post("/login").set("X-Turnstile-Token", "t");

    assert.equal(res.status, 502);
    assert.equal(res.body.error.code, "EXTERNAL_SERVICE_ERROR");
  });
});
