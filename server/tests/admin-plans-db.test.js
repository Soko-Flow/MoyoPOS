require("./helpers/setup");
const hasDb = Boolean(process.env.TEST_DATABASE_URL);
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "";
process.env.AUTH_ACCESS_TOKEN_SECRET = Buffer.alloc(32, 7).toString("base64");
process.env.AUTH_OTP_PEPPER = Buffer.alloc(32, 9).toString("base64");
process.env.AUTH_MFA_ENCRYPTION_KEY = Buffer.alloc(32, 5).toString("base64");
process.env.AUTH_RATE_LIMIT_MAX = "1000";
process.env.GEOIP_DB_PATH = "";

const { randomUUID } = require("node:crypto");
const { describe, it, before, after, mock } = require("node:test");
const assert = require("node:assert/strict");

const queues = require("../src/queues");
mock.method(queues, "enqueue", () => Promise.resolve({ id: "1" }));

const request = require("supertest");
const app = require("../app");
const { getPrisma, disconnectPrisma } = require("../src/lib/database");
const totp = require("../src/modules/auth/utils/totp");
const { hashPassword } = require("../src/modules/auth/utils/password");
const { ROLES } = require("../src/modules/admin/admin.roles");

const PASSWORD = "Integration-Pass-01";
const run = randomUUID().slice(0, 8);
const email = `plans-${run}@test.moyopos.com`;
const planKey = `test-${run}`;
const state = {};

const device = () => ({ id: randomUUID(), name: "CI", platform: "linux" });
const as = (method, path) =>
  request(app)
    [method](`/api/v1${path}`)
    .set("Authorization", `Bearer ${state.accessToken}`);
const admin = (method, path) => as(method, `/admin${path}`);

const freshAppCode = async () => {
  await getPrisma().userMfaMethod.updateMany({
    where: { userId: state.userId },
    data: { lastUsedStep: null },
  });
  return totp.generateCode(state.secret);
};

async function login() {
  let res = await request(app)
    .post("/api/v1/auth/login")
    .send({ email, password: PASSWORD, device: device() });
  if (res.body.data?.mfaRequired) {
    res = await request(app)
      .post("/api/v1/auth/mfa/challenge/verify")
      .send({
        mfaToken: res.body.data.mfaToken,
        method: "AUTHENTICATOR_APP",
        code: await freshAppCode(),
        device: device(),
      });
  }
  assert.equal(res.status, 200, JSON.stringify(res.body));
  state.accessToken = res.body.data.tokens.accessToken;
}

/** Asks for an approval, approves it with the authenticator, returns its id. */
async function approvedFor(method, path, body) {
  const first = await admin(method, path).send(body);
  assert.equal(first.status, 202, JSON.stringify(first.body));
  assert.equal(first.body.data.approvalRequired, true);
  const { id } = first.body.data.approval;

  const approved = await as("post", `/auth/approvals/${id}/approve`).send({
    method: "AUTHENTICATOR_APP",
    code: await freshAppCode(),
  });
  assert.equal(approved.status, 200, JSON.stringify(approved.body));
  return id;
}

describe("admin plans against a real database", { skip: !hasDb }, () => {
  before(async () => {
    const prisma = getPrisma();
    const role = await prisma.role.findUnique({
      where: { key: ROLES.SYSTEM_ADMIN },
      select: { id: true },
    });
    const user = await prisma.user.create({
      data: {
        name: "Plans admin",
        email,
        status: "ACTIVE",
        emailVerifiedAt: new Date(),
        passwordHash: await hashPassword(PASSWORD),
        roleId: role.id,
      },
      select: { id: true },
    });
    state.userId = user.id;

    await login();
    const setup = await as("post", "/auth/mfa/authenticator/setup");
    state.secret = setup.body.data.secret;
    const enabled = await as("post", "/auth/mfa/authenticator/enable").send({
      code: totp.generateCode(state.secret),
    });
    assert.equal(enabled.status, 200);
    // Sign in again with the authenticator, so the session counts as strong.
    await login();
  });

  after(async () => {
    const prisma = getPrisma();
    await prisma.plan.deleteMany({
      where: { key: { startsWith: planKey } },
    });
    await prisma.user.deleteMany({ where: { email } });
    await disconnectPrisma();
  });

  it("shows the seeded plans to anyone, in dollars", async () => {
    const res = await request(app).get("/api/v1/plans");
    assert.equal(res.status, 200);
    assert.match(res.headers["cache-control"], /max-age=300/);

    const byKey = Object.fromEntries(res.body.data.map((p) => [p.key, p]));
    assert.equal(byKey.starter.limits.members, 25);
    assert.equal(byKey.business.limits.members, 50);
    assert.equal(byKey.premium.limits.members, null);
    assert.equal(byKey.premium.limits.establishments, 3);
    assert.deepEqual(byKey.starter.monthlyPrice, {
      amount: 10,
      currency: "USD",
    });
    assert.deepEqual(byKey.starter.yearlyPrice, {
      amount: 100,
      currency: "USD",
    });
    assert.equal(byKey.starter.id, undefined);
    assert.equal(byKey.starter.monthlyPriceCents, undefined);
  });

  it("lists the limits catalogue", async () => {
    const res = await admin("get", "/plans/limits");
    assert.equal(res.status, 200);
    const members = res.body.data.find((l) => l.key === "members");
    assert.equal(members.type, "count");
    const loyalty = res.body.data.find((l) => l.key === "loyalty");
    assert.equal(loyalty.type, "feature");
    assert.equal(loyalty.default, false);
  });

  it("creates a plan and refuses bad input", async () => {
    const res = await admin("post", "/plans").send({
      key: planKey,
      name: "Test plan",
      monthlyPrice: 7,
      limits: { members: 5, loyalty: true },
      isPublic: false,
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    state.planId = res.body.data.id;
    assert.deepEqual(res.body.data.monthlyPrice, {
      amount: 7,
      currency: "USD",
    });
    assert.equal(res.body.data.yearlyPrice, null);
    assert.equal(res.body.data.monthlyPriceCents, undefined);
    assert.equal(res.body.data.limits.members, 5);
    assert.equal(res.body.data.limits.loyalty, true);
    assert.equal(res.body.data.limits.hotelReservations, false);
    assert.equal(res.body.data.createdBy.id, state.userId);

    const again = await admin("post", "/plans").send({
      key: planKey,
      name: "Again",
      monthlyPrice: 7,
    });
    assert.equal(again.status, 409);
    assert.equal(again.body.error.code, "PLAN_KEY_EXISTS");

    const invalid = [
      {
        key: `${planKey}-a`,
        name: "Bad",
        monthlyPrice: 7,
        limits: { teleport: true },
      },
      { key: `${planKey}-b`, name: "Bad", monthlyPrice: 9.999 },
      { key: `${planKey}-c`, name: "Bad", monthlyPrice: -1 },
      { key: `${planKey}-d`, name: "Bad", monthlyPriceCents: 700 },
      { key: "Not A Key", name: "Bad", monthlyPrice: 7 },
    ];
    for (const body of invalid) {
      const bad = await admin("post", "/plans").send(body);
      assert.equal(bad.status, 422, JSON.stringify(body));
    }

    const hidden = await request(app).get("/api/v1/plans");
    assert.ok(!hidden.body.data.some((p) => p.key === planKey));

    const listed = await admin("get", "/plans");
    assert.ok(listed.body.data.some((p) => p.id === state.planId));

    const created = await getPrisma().auditLog.findFirst({
      where: { action: "plan.created", targetId: state.planId },
    });
    assert.equal(created.companyId, null);
    assert.equal(created.actorUserId, state.userId);
  });

  it("edits limits without an approval and merges them", async () => {
    const res = await admin("patch", `/plans/${state.planId}`).send({
      name: "Test plan 2",
      limits: { members: null },
    });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.data.name, "Test plan 2");
    assert.equal(res.body.data.limits.members, null);
    assert.equal(res.body.data.limits.loyalty, true);

    const empty = await admin("patch", `/plans/${state.planId}`).send({});
    assert.equal(empty.status, 422);
  });

  it("refuses an approval used for another price", async () => {
    const id = await approvedFor("patch", `/plans/${state.planId}`, {
      monthlyPrice: 9,
    });
    const other = await admin("patch", `/plans/${state.planId}`).send({
      monthlyPrice: 1,
      approvalId: id,
    });
    assert.equal(other.status, 403);
    assert.equal(other.body.error.code, "APPROVAL_REQUIRED");

    const plan = await admin("get", `/plans/${state.planId}`);
    assert.equal(plan.body.data.monthlyPrice.amount, 7);
  });

  it("applies an approved price", async () => {
    const body = { monthlyPrice: 9, yearlyPrice: 90 };
    const id = await approvedFor("patch", `/plans/${state.planId}`, body);
    const done = await admin("patch", `/plans/${state.planId}`).send({
      ...body,
      approvalId: id,
    });
    assert.equal(done.status, 200, JSON.stringify(done.body));
    assert.deepEqual(done.body.data.monthlyPrice, {
      amount: 9,
      currency: "USD",
    });
    assert.deepEqual(done.body.data.yearlyPrice, {
      amount: 90,
      currency: "USD",
    });

    const audit = await getPrisma().auditLog.findFirst({
      where: { action: "plan.updated", targetId: state.planId },
      orderBy: { occurredAt: "desc" },
    });
    assert.deepEqual(audit.changes.monthlyPriceCents, { from: 700, to: 900 });
    assert.deepEqual(audit.changes.yearlyPriceCents, { from: null, to: 9000 });

    const event = await getPrisma().securityEvent.findFirst({
      where: { event: "admin_plan_updated", targetId: state.planId },
      orderBy: { seq: "desc" },
    });
    assert.equal(event.metadata.priceChanged, true);
  });

  it("archives, restores and deletes", async () => {
    const archived = await admin("post", `/plans/${state.planId}/archive`);
    assert.equal(archived.status, 200);
    assert.equal(archived.body.data.status, "ARCHIVED");

    const twice = await admin("post", `/plans/${state.planId}/archive`);
    assert.equal(twice.status, 409);

    const archivedOnly = await admin("get", "/plans?status=ARCHIVED");
    assert.ok(archivedOnly.body.data.some((p) => p.id === state.planId));

    const restored = await admin("post", `/plans/${state.planId}/restore`);
    assert.equal(restored.status, 200);
    assert.equal(restored.body.data.status, "ACTIVE");

    const deleted = await admin("delete", `/plans/${state.planId}`);
    assert.equal(deleted.status, 204);

    const gone = await admin("get", `/plans/${state.planId}`);
    assert.equal(gone.status, 404);
  });
});
