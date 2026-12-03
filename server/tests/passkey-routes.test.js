require("./helpers/setup");
process.env.AUTH_ACCESS_TOKEN_SECRET = Buffer.alloc(32, 7).toString("base64");
process.env.PASSKEY_RP_ID = "";
process.env.PASSKEY_ORIGINS = "";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const app = require("../app");

describe("passkey routes without a database", () => {
  it("reports passkeys as not configured", async () => {
    const res = await request(app).post("/api/v1/auth/passkeys/login/options");

    assert.equal(res.status, 503);
    assert.equal(res.body.error.code, "PASSKEYS_NOT_CONFIGURED");
  });

  it("requires sign-in to add a passkey", async () => {
    const res = await request(app).post(
      "/api/v1/auth/passkeys/register/options",
    );

    assert.equal(res.status, 401);
  });

  it("rejects a malformed sign-in body", async () => {
    const res = await request(app)
      .post("/api/v1/auth/passkeys/login/verify")
      .send({ response: { id: "not base64!" } });

    assert.equal(res.status, 422);
  });
});
