require("./helpers/setup");
process.env.AUTH_ACCESS_TOKEN_SECRET = Buffer.alloc(32, 7).toString("base64");

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const app = require("../app");
const { renderEmail } = require("../src/emails");

describe("password routes", () => {
  it("requires an email on forgot-password", async () => {
    const res = await request(app)
      .post("/api/v1/auth/forgot-password")
      .send({});

    assert.equal(res.status, 422);
    assert.ok(res.body.error.details.some((d) => d.path === "body.email"));
  });

  it("enforces the password rules on reset-password", async () => {
    const res = await request(app)
      .post("/api/v1/auth/reset-password")
      .send({ email: "a@shop.com", code: "123456", newPassword: "short" });

    assert.equal(res.status, 422);
    assert.ok(
      res.body.error.details.some((d) => d.path === "body.newPassword"),
    );
  });

  it("rejects a reset code that isn't 6 digits", async () => {
    const res = await request(app)
      .post("/api/v1/auth/reset-password")
      .send({ email: "a@shop.com", code: "12ab", newPassword: "a".repeat(15) });

    assert.equal(res.status, 422);
  });

  it("requires a bearer token for change-password", async () => {
    const res = await request(app)
      .post("/api/v1/auth/change-password")
      .send({ currentPassword: "x", newPassword: "a".repeat(15) });

    assert.equal(res.status, 401);
    assert.equal(res.body.error.code, "UNAUTHORIZED");
  });
});

describe("password-changed email", () => {
  const render = (action) =>
    renderEmail({
      template: "password-changed",
      to: "a@shop.com",
      variables: {
        name: "<b>Gael</b>",
        action,
        ipAddress: "197.0.0.1",
        location: "Kigali, Rwanda",
        time: "2 Dec 2026, 14:03 GMT+2",
      },
    });

  it("explains a reset and escapes HTML", () => {
    const message = render("reset");

    assert.equal(message.subject, "Your MarketFlow password was changed");
    assert.match(message.text, /reset with an email code/);
    assert.match(message.text, /All devices were signed out/);
    assert.match(message.html, /&lt;b&gt;Gael&lt;\/b&gt;/);
  });

  it("explains a change from a signed-in device", () => {
    assert.match(render("changed").text, /other devices were signed out/);
  });

  it("uses the reset copy in the auth-code email", () => {
    const message = renderEmail({
      template: "auth-code",
      purpose: "RESET_PASSWORD",
      to: "a@shop.com",
      variables: { name: "Gael", code: "123456", expiresInMinutes: 5 },
    });
    assert.equal(message.subject, "Reset your MarketFlow password");
  });
});
