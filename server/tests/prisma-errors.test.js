require("./helpers/setup");
const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const request = require("supertest");
const requestId = require("../src/middleware/requestId");
const httpLogger = require("../src/middleware/httpLogger");
const errorHandler = require("../src/middleware/errorHandler");
const { isUniqueViolation } = require("../src/lib/prismaErrors");

const prismaError = (code, meta = {}) =>
  Object.assign(new Error("prisma"), { code, meta, clientVersion: "7.0.0" });

function appThrowing(err) {
  const app = express();
  app.use(requestId);
  app.use(httpLogger);
  app.get("/", () => {
    throw err;
  });
  app.use(errorHandler);
  return app;
}

describe("Prisma error mapping", () => {
  for (const [code, status, apiCode] of [
    ["P2002", 409, "CONFLICT"],
    ["P2003", 409, "CONFLICT"],
    ["P2025", 404, "NOT_FOUND"],
  ]) {
    it(`maps ${code} to ${status}`, async () => {
      const res = await request(appThrowing(prismaError(code))).get("/");
      assert.equal(res.status, status);
      assert.equal(res.body.error.code, apiCode);
    });
  }

  it("finds the unique field in meta.target or the adapter error", () => {
    assert.ok(
      isUniqueViolation(prismaError("P2002", { target: ["email"] }), "email"),
    );
    assert.ok(
      isUniqueViolation(
        prismaError("P2002", {
          driverAdapterError: { cause: { constraint: { fields: ["email"] } } },
        }),
        "email",
      ),
    );
    assert.ok(!isUniqueViolation(prismaError("P2003"), "email"));
  });

  it("finds the unique field from the adapter's index name", () => {
    // What the pg adapter sends for @@unique([companyId, name]).
    const err = prismaError("P2002", {
      modelName: "Establishment",
      driverAdapterError: {
        cause: {
          kind: "UniqueConstraintViolation",
          constraint: { index: "establishments_companyId_name_key" },
          table: "establishments",
        },
      },
    });
    assert.ok(isUniqueViolation(err, "name"));
    assert.ok(isUniqueViolation(err, "companyId"));
    assert.ok(!isUniqueViolation(err, "email"));
    // Table names with underscores aren't mistaken for columns.
    const session = prismaError("P2002", {
      driverAdapterError: {
        cause: {
          constraint: { index: "auth_sessions_refreshHash_key" },
          table: "auth_sessions",
        },
      },
    });
    assert.ok(isUniqueViolation(session, "refreshHash"));
    assert.ok(!isUniqueViolation(session, "auth"));
  });
});
