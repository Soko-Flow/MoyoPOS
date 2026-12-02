require("./helpers/setup");
const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const app = require("../app");
const { pingRedis } = require("../src/lib/redis");

describe("GET /ready", () => {
  it("reports ready, with redis disabled when not configured", async () => {
    const res = await request(app).get("/ready");

    assert.equal(res.status, 200);
    assert.equal(res.body.status, "ready");
    assert.equal(res.body.checks.database, "disabled");
    assert.equal(res.body.checks.redis, "disabled");
  });

  it("pingRedis reports disabled without REDIS_URL", async () => {
    assert.equal(await pingRedis(), "disabled");
  });
});
