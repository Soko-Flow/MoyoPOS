require("./helpers/setup");
const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const app = require("../app");

describe("auth routes validation", () => {
  it("rejects a verify-email code that isn't 6 digits", async () => {
    const res = await request(app)
      .post("/api/v1/auth/verify-email")
      .send({ email: "a@shop.com", code: "12ab" });

    assert.equal(res.status, 422);
    assert.equal(res.body.error.code, "VALIDATION_ERROR");
    assert.ok(res.body.error.details.some((d) => d.path === "body.code"));
  });

  it("rejects unknown fields on verify-email", async () => {
    const res = await request(app)
      .post("/api/v1/auth/verify-email")
      .send({ email: "a@shop.com", code: "123456", extra: true });

    assert.equal(res.status, 422);
  });

  it("requires an email on resend-code", async () => {
    const res = await request(app).post("/api/v1/auth/resend-code").send({});

    assert.equal(res.status, 422);
    assert.ok(res.body.error.details.some((d) => d.path === "body.email"));
  });
});
