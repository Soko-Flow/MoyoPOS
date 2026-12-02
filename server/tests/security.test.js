require("./helpers/setup");
const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const app = require("../app");

describe("security headers", () => {
  it("sets helmet headers and hides x-powered-by", async () => {
    const res = await request(app).get("/health");

    assert.equal(res.headers["x-content-type-options"], "nosniff");
    assert.ok(res.headers["strict-transport-security"]);
    assert.equal(res.headers["x-powered-by"], undefined);
  });
});

describe("CORS", () => {
  it("allows a configured origin", async () => {
    const res = await request(app)
      .get("/health")
      .set("Origin", "http://localhost:5173");

    assert.equal(
      res.headers["access-control-allow-origin"],
      "http://localhost:5173",
    );
    assert.equal(res.headers["access-control-allow-credentials"], "true");
  });

  it("does not send CORS headers to an unknown origin", async () => {
    const res = await request(app)
      .get("/health")
      .set("Origin", "http://evil.example");

    assert.equal(res.headers["access-control-allow-origin"], undefined);
  });

  it("answers preflight requests", async () => {
    const res = await request(app)
      .options("/api/v1")
      .set("Origin", "http://localhost:5173")
      .set("Access-Control-Request-Method", "POST");

    assert.equal(res.status, 204);
    assert.ok(res.headers["access-control-allow-methods"]);
  });
});
