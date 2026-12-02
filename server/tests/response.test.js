require("./helpers/setup");
const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  ok,
  created,
  accepted,
  noContent,
  paginated,
} = require("../src/utils/response");
const { paginationQuery, toOffset } = require("../src/utils/pagination");

function fakeRes() {
  return {
    statusCode: null,
    body: undefined,
    headers: {},
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
    send(body) {
      this.body = body;
      return this;
    },
    location(url) {
      this.headers.location = url;
      return this;
    },
  };
}

describe("response helpers", () => {
  it("ok wraps data, with optional meta", () => {
    const res = fakeRes();
    ok(res, { id: 1 });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: { id: 1 } });

    const withMeta = fakeRes();
    ok(withMeta, [], { source: "cache" });
    assert.deepEqual(withMeta.body, { data: [], meta: { source: "cache" } });
  });

  it("created returns 201 and sets Location", () => {
    const res = fakeRes();
    created(res, { id: 7 }, { location: "/api/v1/items/7" });
    assert.equal(res.statusCode, 201);
    assert.equal(res.headers.location, "/api/v1/items/7");
    assert.deepEqual(res.body, { data: { id: 7 } });
  });

  it("accepted returns 202", () => {
    const res = fakeRes();
    accepted(res, { jobId: "abc" });
    assert.equal(res.statusCode, 202);
    assert.deepEqual(res.body, { data: { jobId: "abc" } });
  });

  it("noContent returns 204 with no body", () => {
    const res = fakeRes();
    noContent(res);
    assert.equal(res.statusCode, 204);
    assert.equal(res.body, undefined);
  });

  it("paginated builds the meta block", () => {
    const res = fakeRes();
    paginated(res, [{ id: 1 }], { page: 2, limit: 10, total: 25 });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body.meta, {
      page: 2,
      limit: 10,
      total: 25,
      totalPages: 3,
      hasNext: true,
      hasPrev: true,
    });
  });

  it("paginated handles an empty list", () => {
    const res = fakeRes();
    paginated(res, [], { page: 1, limit: 20, total: 0 });
    assert.equal(res.body.meta.totalPages, 1);
    assert.equal(res.body.meta.hasNext, false);
    assert.equal(res.body.meta.hasPrev, false);
  });
});

describe("pagination helpers", () => {
  it("applies defaults and coerces strings", () => {
    assert.deepEqual(paginationQuery.parse({}), { page: 1, limit: 20 });
    assert.deepEqual(paginationQuery.parse({ page: "3", limit: "50" }), {
      page: 3,
      limit: 50,
    });
  });

  it("rejects invalid values", () => {
    assert.throws(() => paginationQuery.parse({ limit: "1000" }));
    assert.throws(() => paginationQuery.parse({ page: "0" }));
  });

  it("computes the database offset", () => {
    assert.equal(toOffset({ page: 1, limit: 20 }), 0);
    assert.equal(toOffset({ page: 3, limit: 20 }), 40);
  });
});
