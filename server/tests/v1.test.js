require("./helpers/setup");
const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const app = require("../app");

describe("versioned routing", () => {
  it("serves API info under /api/v1", async () => {
    const res = await request(app).get("/api/v1");

    assert.equal(res.status, 200);
    assert.equal(res.body.data.version, "v1");
    assert.equal(res.body.data.name, "MarketFlow API");
  });

  it("returns NOT_FOUND for an unknown version", async () => {
    const res = await request(app).get("/api/v2");

    assert.equal(res.status, 404);
    assert.equal(res.body.error.code, "NOT_FOUND");
  });
});
