require("./helpers/setup");
process.env.AUTH_ACCESS_TOKEN_SECRET = Buffer.alloc(32, 7).toString("base64");
process.env.AUTH_OTP_PEPPER = Buffer.alloc(32, 9).toString("base64");
process.env.GEOIP_DB_PATH = "";

const { describe, it, mock } = require("node:test");
const assert = require("node:assert/strict");

const reauthService = require("../src/modules/auth/services/reauth.service");
mock.method(reauthService, "availableMethods", () =>
  Promise.resolve(["PASSWORD", "EMAIL_OTP"]),
);

const request = require("supertest");
const app = require("../app");
const {
  recordEvent,
  hashSubject,
} = require("../src/modules/security/security.service");
const {
  EVENTS,
  VISIBLE_EVENTS,
} = require("../src/modules/security/security.events");
const {
  hashPayload,
} = require("../src/modules/auth/services/approval.service");
const requireRecentAuth = require("../src/middleware/requireRecentAuth");

const fakeDb = () => {
  const create = mock.fn(() => Promise.resolve({}));
  return { db: { securityEvent: { create } }, create };
};

describe("security event catalogue", () => {
  it("gives every event a level, an outcome and an allow-list", () => {
    for (const [name, spec] of Object.entries(EVENTS)) {
      assert.match(name, /^[a-z]+(_[a-z]+)+$/);
      assert.ok(["INFO", "WARN", "CRITICAL"].includes(spec.level), name);
      assert.ok(["SUCCESS", "FAILURE"].includes(spec.outcome), name);
      assert.ok(Array.isArray(spec.fields), name);
    }
    assert.ok(VISIBLE_EVENTS.includes("authn_login_success"));
    assert.ok(!VISIBLE_EVENTS.includes("excess_rate_limit_exceeded"));
  });
});

describe("recordEvent", () => {
  it("keeps only allow-listed metadata", async () => {
    const { db, create } = fakeDb();
    await recordEvent(
      "authn_login_fail",
      {
        userId: "u1",
        context: { ip: "127.0.0.1", userAgent: "CI", sessionId: "s1" },
        metadata: { method: "PASSWORD", reason: "X", password: "secret" },
      },
      db,
    );

    const { data } = create.mock.calls[0].arguments[0];
    assert.equal(data.event, "authn_login_fail");
    assert.equal(data.level, "WARN");
    assert.equal(data.outcome, "FAILURE");
    assert.equal(data.userId, "u1");
    assert.equal(data.sessionId, "s1");
    assert.equal(data.ipAddress, "127.0.0.1");
    assert.deepEqual(data.metadata, { method: "PASSWORD", reason: "X" });
  });

  it("stores an HMAC instead of an unknown email", async () => {
    const { db, create } = fakeDb();
    await recordEvent(
      "authn_login_fail",
      { subject: " Someone@Shop.com " },
      db,
    );

    const { data } = create.mock.calls[0].arguments[0];
    assert.equal(data.subjectHash, hashSubject("someone@shop.com"));
    assert.ok(!JSON.stringify(data).includes("someone"));
  });

  it("throws for an unknown event inside a transaction", async () => {
    const { db } = fakeDb();
    await assert.rejects(recordEvent("made_up_event", {}, db));
  });

  it("never throws in best-effort mode", async () => {
    await recordEvent("made_up_event", {});
    await recordEvent("authn_login_success", { userId: "u1" });
  });
});

describe("approval payload hash", () => {
  it("ignores key order but not values", () => {
    const a = hashPayload("payout.create", {
      amount: 5000,
      currency: "USD",
      destination: { type: "mobile", number: "+250780000000" },
    });
    const b = hashPayload("payout.create", {
      destination: { number: "+250780000000", type: "mobile" },
      currency: "USD",
      amount: 5000,
    });
    const changed = hashPayload("payout.create", {
      amount: 5001,
      currency: "USD",
      destination: { type: "mobile", number: "+250780000000" },
    });

    assert.equal(a, b);
    assert.notEqual(a, changed);
    assert.notEqual(a, hashPayload("refund.create", { amount: 5000 }));
  });
});

describe("requireRecentAuth", () => {
  const run = async (authenticatedAt) => {
    const next = mock.fn();
    const req = { user: { id: "u1", authenticatedAt } };
    await requireRecentAuth(600)(req, {}, next);
    return next;
  };

  it("lets a recently authenticated session through", async () => {
    const next = await run(new Date(Date.now() - 60_000));
    assert.equal(next.mock.callCount(), 1);
  });

  it("asks an older session to confirm it's the user", async () => {
    await assert.rejects(run(new Date(Date.now() - 601_000)), (err) => {
      assert.equal(err.statusCode, 403);
      assert.equal(err.code, "REAUTH_REQUIRED");
      assert.deepEqual(err.details, {
        maxAgeSeconds: 600,
        methods: ["PASSWORD", "EMAIL_OTP"],
      });
      return true;
    });
  });
});

describe("re-auth, activity and approval routes without a database", () => {
  for (const [method, path] of [
    ["get", "/reauth"],
    ["post", "/reauth"],
    ["get", "/activity"],
    ["get", "/approvals/6c9a0b8e-1d2f-4a3b-9c8d-7e6f5a4b3c2d"],
  ]) {
    it(`requires sign-in for ${method.toUpperCase()} ${path}`, async () => {
      const res = await request(app)[method](`/api/v1/auth${path}`);
      assert.equal(res.status, 401);
    });
  }
});
