require("./helpers/setup");
const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const app = require("../app");

describe("GET /health", () => {
  it("returns service status", async () => {
    const res = await request(app).get("/health");

    assert.equal(res.status, 200);
    assert.equal(res.body.status, "ok");
    assert.equal(res.body.service, "marketflow-server");
    assert.ok(!Number.isNaN(Date.parse(res.body.time)));
  });
});
