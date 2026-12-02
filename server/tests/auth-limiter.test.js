process.env.AUTH_RATE_LIMIT_MAX = "3";
require("./helpers/setup");
const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const request = require("supertest");
const requestId = require("../src/middleware/requestId");
const httpLogger = require("../src/middleware/httpLogger");
const errorHandler = require("../src/middleware/errorHandler");
const { authLimiter } = require("../src/middleware/security");

function buildApp() {
  const app = express();
  app.use(requestId);
  app.use(httpLogger);
  app.use(express.json());
  app.post("/login", authLimiter, (req, res) =>
    res.status(401).json({ error: { code: "UNAUTHORIZED" } }),
  );
  app.post("/ok", authLimiter, (req, res) => res.json({ data: "fine" }));
  app.use(errorHandler);
  return app;
}

describe("auth limiter", () => {
  const app = buildApp();
  const attempt = (email) => request(app).post("/login").send({ email });

  it("blocks one account after too many failed attempts", async () => {
    for (let i = 0; i < 3; i++) {
      assert.equal((await attempt("a@shop.com")).status, 401);
    }
    const blocked = await attempt("a@shop.com");
    assert.equal(blocked.status, 429);
    assert.equal(blocked.body.error.code, "TOO_MANY_REQUESTS");
  });

  it("does not block other accounts on the same IP", async () => {
    assert.equal((await attempt("b@shop.com")).status, 401);
  });

  it("treats email case and spaces as the same account", async () => {
    const res = await attempt("  A@SHOP.com ");
    assert.equal(res.status, 429);
  });

  it("does not count successful requests", async () => {
    for (let i = 0; i < 6; i++) {
      const res = await request(app).post("/ok").send({ email: "c@shop.com" });
      assert.equal(res.status, 200);
    }
  });
});
