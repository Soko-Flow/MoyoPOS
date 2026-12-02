require("./helpers/setup");
const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { z } = require("zod");
const v = require("../src/utils/validators");

const ok = (schema, input) => schema.safeParse(input);

describe("identifiers", () => {
  it("accepts uuids and rejects other ids", () => {
    assert.ok(ok(v.uuid, "3f2b8c1e-9d4a-4c1b-8e2f-1a2b3c4d5e6f").success);
    assert.equal(ok(v.uuid, "123").success, false);
  });
});

describe("people fields", () => {
  it("normalizes email", () => {
    assert.equal(ok(v.email, "  Gael@Shop.COM ").data, "gael@shop.com");
    assert.equal(ok(v.email, "not-an-email").success, false);
  });

  it("normalizes phone numbers to E.164", () => {
    assert.equal(ok(v.phone, "+243 970-000-000").data, "+243970000000");
    assert.equal(ok(v.phone, "0970000000").success, false);
  });

  it("enforces the password rules", () => {
    assert.ok(ok(v.password, "abcdefg1").success);
    assert.equal(ok(v.password, "short1").success, false);
    assert.equal(ok(v.password, "onlyletters").success, false);
    assert.equal(ok(v.password, "12345678").success, false);
  });

  it("accepts 4 to 6 digit PINs only", () => {
    assert.ok(ok(v.pin, "1234").success);
    assert.equal(ok(v.pin, "12").success, false);
    assert.equal(ok(v.pin, "12a4").success, false);
  });
});

describe("money", () => {
  it("accepts integer minor units", () => {
    assert.ok(ok(v.money, { amount: 1050, currency: "USD" }).success);
  });

  it("rejects floats, zero, negatives and unknown currencies", () => {
    assert.equal(ok(v.money, { amount: 10.5, currency: "USD" }).success, false);
    assert.equal(ok(v.money, { amount: 0, currency: "USD" }).success, false);
    assert.equal(ok(v.money, { amount: -5, currency: "USD" }).success, false);
    assert.equal(ok(v.money, { amount: 100, currency: "XXX" }).success, false);
  });
});

describe("query helpers", () => {
  const query = v.refineDateRange(
    z.object({
      ...v.pagination,
      ...v.dateRange,
      search: v.search,
      active: v.booleanQuery.optional(),
      sort: v.sortQuery(["createdAt", "name"]),
    }),
  );

  it("applies defaults", () => {
    const r = ok(query, {});
    assert.equal(r.data.page, 1);
    assert.equal(r.data.limit, 20);
    assert.deepEqual(r.data.sort, [{ field: "createdAt", direction: "desc" }]);
  });

  it("treats empty strings as missing", () => {
    const r = ok(query, { search: "", from: "" });
    assert.equal(r.data.search, undefined);
    assert.equal(r.data.from, undefined);
  });

  it("parses booleans correctly", () => {
    assert.equal(ok(query, { active: "false" }).data.active, false);
    assert.equal(ok(query, { active: "true" }).data.active, true);
    assert.equal(ok(query, { active: "yes" }).success, false);
  });

  it("parses sort and rejects fields outside the whitelist", () => {
    const r = ok(query, { sort: "-createdAt,name" });
    assert.deepEqual(r.data.sort, [
      { field: "createdAt", direction: "desc" },
      { field: "name", direction: "asc" },
    ]);
    assert.equal(ok(query, { sort: "password" }).success, false);
    assert.equal(ok(query, { sort: "name; DROP TABLE" }).success, false);
  });

  it("validates the date range order", () => {
    assert.ok(ok(query, { from: "2026-01-01", to: "2026-01-31" }).success);
    assert.equal(
      ok(query, { from: "2026-02-01", to: "2026-01-01" }).success,
      false,
    );
    assert.equal(ok(query, { from: "not-a-date" }).success, false);
  });
});

describe("idempotency header", () => {
  it("requires a safe key", () => {
    const schema = v.idempotencyHeader;
    assert.ok(
      ok(schema, { headers: { "idempotency-key": "sale-2026-abc123" } })
        .success,
    );
    assert.equal(ok(schema, { headers: {} }).success, false);
    assert.equal(
      ok(schema, { headers: { "idempotency-key": "short" } }).success,
      false,
    );
  });
});
