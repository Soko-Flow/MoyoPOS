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

    assert.equal(message.subject, "New sign-in to your MarketFlow account");
    assert.match(message.text, /Front desk PC \(windows\)/);
    assert.match(message.html, /&lt;b&gt;Gael&lt;\/b&gt;/);
    assert.ok(!message.html.includes("<b>Gael</b>"));
  });
});

describe("account deletion and admin routes", () => {
  it("requires a bearer token to delete an account", async () => {
    const res = await request(app)
      .delete("/api/v1/auth/account")
      .send({ confirm: "DELETE" });

    assert.equal(res.status, 401);
  });

  it("requires a bearer token for admin routes", async () => {
    for (const [method, path] of [
      ["get", "/users"],
      ["get", "/security-events/verify"],
      ["delete", "/users/7c9e6679-7425-40de-944b-e07fc1f90ae7"],
    ]) {
      const res = await request(app)[method](`/api/v1/admin${path}`);
      assert.equal(res.status, 401, path);
    }
  });

  const deleted = (by) =>
    renderEmail({
      template: "account-deleted",
      to: "a@shop.com",
      variables: { name: "<b>Gael</b>", by, time: "3 Dec 2026, 10:00 GMT+2" },
    });

  it("explains who deleted the account and escapes HTML", () => {
    const self = deleted("self");
    assert.equal(self.subject, "Your MarketFlow account was deleted");
    assert.match(self.text, /at your request/);
    assert.ok(self.html.includes("&lt;b&gt;Gael&lt;/b&gt;"));
    assert.ok(!self.html.includes("<b>Gael</b>"));

    assert.match(deleted("admin").text, /by a MarketFlow administrator/);
    assert.throws(() => deleted("someone"), /Invalid account-deleted/);
  });
});
