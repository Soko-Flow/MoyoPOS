require("./helpers/setup");
const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const app = require("../app");

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

describe("request id", () => {
  it("generates an id when none is sent", async () => {
    const res = await request(app).get("/health");
    assert.match(res.headers["x-request-id"], UUID);
  });

  it("reuses a safe incoming id", async () => {
    const res = await request(app)
      .get("/health")
      .set("X-Request-Id", "my-trace-123");
    assert.equal(res.headers["x-request-id"], "my-trace-123");
  });

  it("replaces an unsafe incoming id", async () => {
    const res = await request(app)
      .get("/health")
      .set("X-Request-Id", "bad id with spaces!");
    assert.match(res.headers["x-request-id"], UUID);
  });

  it("includes the same id in error bodies", async () => {
    const res = await request(app)
      .get("/nope")
      .set("X-Request-Id", "trace-404");
    assert.equal(res.body.error.requestId, "trace-404");
  });
});
