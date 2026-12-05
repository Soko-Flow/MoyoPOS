require("./helpers/setup");
process.env.GOOGLE_CLIENT_ID = "test-client.apps.googleusercontent.com";
process.env.GOOGLE_CLIENT_SECRET = "test-secret";

const { describe, it, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const app = require("../app");
const { exchangeCode } = require("../src/lib/google");

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

const idToken = (claims) =>
  ["h", Buffer.from(JSON.stringify(claims)).toString("base64url"), "s"].join(
    ".",
  );

const goodClaims = (overrides = {}) => ({
  iss: "https://accounts.google.com",
  aud: process.env.GOOGLE_CLIENT_ID,
  exp: Math.floor(Date.now() / 1000) + 3600,
  sub: "1234567890",
  email: "Gael@Example.com",
  email_verified: true,
  name: "Gael",
  ...overrides,
});

function stubGoogle(status, body, calls = []) {
  globalThis.fetch = (url, init) => {
    calls.push({ url, init });
    return Promise.resolve({
      ok: status === 200,
      status,
      json: () => Promise.resolve(body),
    });
  };
  return calls;
}

const grant = {
  code: "4/0Atest-code",
  codeVerifier: "a".repeat(43),
  redirectUri: "http://127.0.0.1:53682",
};

describe("google code exchange", () => {
  it("returns the profile and sends the PKCE verifier and secret", async () => {
    const calls = stubGoogle(200, { id_token: idToken(goodClaims()) });
    const profile = await exchangeCode(grant);

    assert.deepEqual(profile, {
      sub: "1234567890",
      email: "gael@example.com",
      name: "Gael",
    });
    assert.equal(calls[0].url, "https://oauth2.googleapis.com/token");
    const body = calls[0].init.body;
    assert.equal(body.get("code_verifier"), grant.codeVerifier);
    assert.equal(body.get("client_secret"), "test-secret");
    assert.equal(body.get("grant_type"), "authorization_code");
  });

  it("rejects a token for another client", async () => {
    stubGoogle(200, { id_token: idToken(goodClaims({ aud: "someone-else" })) });
    await assert.rejects(exchangeCode(grant), { code: "GOOGLE_AUTH_FAILED" });
  });

  it("rejects an expired token", async () => {
    stubGoogle(200, { id_token: idToken(goodClaims({ exp: 1 })) });
    await assert.rejects(exchangeCode(grant), { code: "GOOGLE_AUTH_FAILED" });
  });

  it("rejects an unverified Google email", async () => {
    stubGoogle(200, {
      id_token: idToken(goodClaims({ email_verified: false })),
    });
    await assert.rejects(exchangeCode(grant), {
      code: "GOOGLE_EMAIL_NOT_VERIFIED",
    });
  });

  it("fails when Google refuses the code", async () => {
    stubGoogle(400, { error: "invalid_grant" });
    await assert.rejects(exchangeCode(grant), { code: "GOOGLE_AUTH_FAILED" });
  });

  it("reports an outage as an external service error", async () => {
    globalThis.fetch = () => Promise.reject(new Error("network down"));
    await assert.rejects(exchangeCode(grant), {
      code: "EXTERNAL_SERVICE_ERROR",
    });
  });
});

describe("POST /auth/google validation", () => {
  it("only accepts a loopback redirect URI", async () => {
    const res = await request(app)
      .post("/api/v1/auth/google")
      .send({
        ...grant,
        redirectUri: "https://evil.example/callback",
        device: {
          id: "6f1c2b9e-4d3a-4e8b-9a71-2c5d8e0f4a13",
          name: "PC",
          platform: "windows",
        },
      });

    assert.equal(res.status, 422);
    assert.ok(
      res.body.error.details.some((d) => d.path === "body.redirectUri"),
    );
  });
});
