require("./helpers/setup");

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");

const app = require("../app");
const {
  LIMITS,
  limitsSchema,
  resolveLimits,
} = require("../src/modules/plans/plan.limits");

describe("plan limits catalogue", () => {
  it("fills every key, with closed defaults", () => {
    const limits = resolveLimits({ members: 25, loyalty: true, old: 3 });
    assert.deepEqual(Object.keys(limits), Object.keys(LIMITS));
    assert.equal(limits.members, 25);
    assert.equal(limits.loyalty, true);
    assert.equal(limits.hotelReservations, false);
    assert.equal(limits.products, 0);
    assert.equal(limits.old, undefined);
    assert.equal(resolveLimits({ members: null }).members, null);
  });

  it("refuses unknown keys and wrong types", () => {
    assert.ok(limitsSchema.safeParse({ members: null, loyalty: true }).success);
    for (const bad of [
      { unknown: 1 },
      { members: -1 },
      { members: 1.5 },
      { members: "10" },
      { loyalty: 1 },
      { loyalty: null },
    ]) {
      assert.equal(
        limitsSchema.safeParse(bad).success,
        false,
        JSON.stringify(bad),
      );
    }
  });
});

describe("admin plan routes without a session", () => {
  it("need a signed-in admin", async () => {
    const id = "6f1c2a4e-8a7b-4c1d-9e2f-3a4b5c6d7e8f";
    const calls = [
      request(app).get("/api/v1/admin/plans"),
      request(app).get("/api/v1/admin/plans/limits"),
      request(app).post("/api/v1/admin/plans").send({}),
      request(app).patch(`/api/v1/admin/plans/${id}`).send({ name: "x" }),
      request(app).post(`/api/v1/admin/plans/${id}/archive`),
      request(app).delete(`/api/v1/admin/plans/${id}`),
    ];
    for (const res of await Promise.all(calls)) assert.equal(res.status, 401);
  });
});
