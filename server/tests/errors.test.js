require("./helpers/setup");
const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const app = require("../app");

describe("error handling", () => {
  it("returns the NOT_FOUND shape for unknown routes", async () => {
    const res = await request(app).get("/nope");

    assert.equal(res.status, 404);
    assert.equal(res.body.error.code, "NOT_FOUND");
    assert.ok(res.body.error.requestId);
  });

  it("maps typed errors to their status and code", async () => {
    const res = await request(app).get("/__debug/forbidden");

    assert.equal(res.status, 403);
    assert.equal(res.body.error.code, "FORBIDDEN");
  });

  it("hides internals on unexpected errors", async () => {
    const res = await request(app).get("/__debug/error");

    assert.equal(res.status, 500);
    assert.equal(res.body.error.code, "INTERNAL_ERROR");
    assert.equal(res.body.error.message, "Internal server error");
    assert.equal(res.body.error.stack, undefined);
    assert.ok(res.body.error.requestId);
  });

  it("rejects malformed JSON", async () => {
    const res = await request(app)
      .post("/api/v1")
      .set("Content-Type", "application/json")
      .send("{bad");

    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, "BAD_REQUEST");
    assert.equal(res.body.error.message, "Invalid JSON body");
  });

  it("rejects bodies over the size limit", async () => {
    const res = await request(app)
      .post("/api/v1")
      .send({ data: "x".repeat(2 * 1024 * 1024) });

    assert.equal(res.status, 413);
    assert.equal(res.body.error.code, "PAYLOAD_TOO_LARGE");
  });
});
