require("./helpers/setup");
process.env.REDIS_URL = process.env.TEST_REDIS_URL ?? "";

const { describe, it, after } = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const app = require("../app");
const { getRedis, pingRedis, closeRedis } = require("../src/lib/redis");

const hasRedis = Boolean(process.env.TEST_REDIS_URL);

after(() => closeRedis());

describe("redis integration", { skip: !hasRedis }, () => {
  it("pings", async () => {
    assert.equal(await pingRedis(), "up");
  });

  it("/ready reports redis up", async () => {
    const res = await request(app).get("/ready");
    assert.equal(res.status, 200);
    assert.equal(res.body.checks.redis, "up");
  });

  it("can write and read a value", async () => {
    const redis = getRedis();
    await redis.set("marketflow:test:ping", "1", "EX", 10);
    assert.equal(await redis.get("marketflow:test:ping"), "1");
  });

  it("stores rate-limit counters in Redis", async () => {
    await request(app).get("/api/v1");
    const keys = await getRedis().keys("marketflow:rl:global:*");
    assert.ok(keys.length > 0);
  });
});
