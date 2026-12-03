require("./helpers/setup");
process.env.AUTH_ACCESS_TOKEN_SECRET = Buffer.alloc(32, 7).toString("base64");
process.env.GEOIP_DB_PATH = "";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const app = require("../app");
const { lookupIp } = require("../src/lib/geoip");
const { renderEmail } = require("../src/emails");

describe("login and session routes", () => {
  it("validates the login body", async () => {
    const res = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: "a@shop.com", password: "x", device: { id: "nope" } });

    assert.equal(res.status, 422);
    assert.equal(res.body.error.code, "VALIDATION_ERROR");
  });

  it("rejects a malformed refresh token", async () => {
    const res = await request(app)
      .post("/api/v1/auth/refresh")
      .send({ refreshToken: "short" });

    assert.equal(res.status, 422);
  });

  it("requires a bearer token for protected routes", async () => {
    const res = await request(app).get("/api/v1/auth/sessions");

    assert.equal(res.status, 401);
    assert.equal(res.body.error.code, "UNAUTHORIZED");
  });

  it("rejects an invalid access token", async () => {
    const res = await request(app)
      .get("/api/v1/auth/me")
      .set("Authorization", "Bearer aaa.bbb.ccc");

    assert.equal(res.status, 401);
  });
});

describe("geoip", () => {
  it("returns unknown when no database is configured", () => {
    assert.deepEqual(lookupIp("8.8.8.8"), {
      country: null,
      countryCode: null,
      city: null,
    });
  });
});

describe("new-device email", () => {
  it("renders the details and escapes HTML", () => {
    const message = renderEmail({
      template: "new-device",
      to: "a@shop.com",
      variables: {
        name: "<b>Gael</b>",
        deviceName: "Front desk PC",
        platform: "windows",
        ipAddress: "197.0.0.1",
        location: "Kigali, Rwanda",
        time: "2 Dec 2026, 14:03 CAT",
      },
    });

    assert.equal(message.subject, "New sign-in to your SokoFlow account");
    assert.match(message.text, /Front desk PC \(windows\)/);
    assert.match(message.html, /&lt;b&gt;Gael&lt;\/b&gt;/);
    assert.ok(!message.html.includes("<b>Gael</b>"));
  });
});
