process.env.RATE_LIMIT_MAX = "3";
require("./helpers/setup");
const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const app = require("../app");

describe("global rate limiter", () => {
  it("does not count CORS preflight requests", async () => {
    for (let i = 0; i < 5; i++) {
      const res = await request(app)
        .options("/api/v1")
        .set("Origin", "http://localhost:5173")
        .set("Access-Control-Request-Method", "GET");
      assert.equal(res.status, 204);
    }
    const res = await request(app).get("/api/v1");
    assert.equal(res.status, 200);
  });

  it("blocks requests over the limit with the standard error shape", async () => {
    await request(app).get("/api/v1");
    await request(app).get("/api/v1");

    const blocked = await request(app).get("/api/v1");
    assert.equal(blocked.status, 429);
    assert.equal(blocked.body.error.code, "TOO_MANY_REQUESTS");
    assert.ok(blocked.body.error.requestId);
  });

  it("never limits GET /health", async () => {
    for (let i = 0; i < 6; i++) {
      const res = await request(app).get("/health");
      assert.equal(res.status, 200);
    }
  });

  it("does limit non-GET requests to /health", async () => {
    const res = await request(app).post("/health");
    assert.equal(res.status, 429);
  });
});
