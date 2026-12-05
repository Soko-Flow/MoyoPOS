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
    await login();
  });

  after(async () => {
    const prisma = getPrisma();
    await prisma.plan.deleteMany({
      where: { key: { startsWith: `test-${run}` } },
    });
    await prisma.user.deleteMany({ where: { email } });
    await disconnectPrisma();
  });

  it("shows the seeded plans to anyone", async () => {
    const res = await request(app).get("/api/v1/plans");
    assert.equal(res.status, 200);
    const byKey = Object.fromEntries(res.body.data.map((p) => [p.key, p]));
    assert.equal(byKey.starter.limits.members, 25);
    assert.equal(byKey.business.limits.members, 50);
    assert.equal(byKey.premium.limits.members, null);
    assert.deepEqual(byKey.starter.monthlyPrice, {
      amount: 1000,
      currency: "USD",
    });
    assert.equal(byKey.starter.id, undefined);
  });

  it("lists the limits catalogue", async () => {
    const res = await admin("get", "/plans/limits");
    assert.equal(res.status, 200);
    const members = res.body.data.find((l) => l.key === "members");
    assert.equal(members.type, "count");
  });

  it("creates a plan and refuses a duplicate key", async () => {
    const res = await admin("post", "/plans").send({
      key: planKey,
      name: "Test plan",
      monthlyPriceCents: 700,
      limits: { members: 5, loyalty: true },
      isPublic: false,
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    state.planId = res.body.data.id;
    assert.equal(res.body.data.limits.members, 5);
    assert.equal(res.body.data.limits.hotelReservations, false);

    const again = await admin("post", "/plans").send({
      key: planKey,
      name: "Again",
      monthlyPriceCents: 700,
    });
    assert.equal(again.status, 409);
    assert.equal(again.body.error.code, "PLAN_KEY_EXISTS");

    const unknown = await admin("post", "/plans").send({
      key: `${planKey}-x`,
      name: "Bad",
      monthlyPriceCents: 700,
      limits: { teleport: true },
    });
    assert.equal(unknown.status, 422);

    const hidden = await request(app).get("/api/v1/plans");
    assert.ok(!hidden.body.data.some((p) => p.key === planKey));
  });

  it("edits limits without an approval and merges them", async () => {
    const res = await admin("patch", `/plans/${state.planId}`).send({
      name: "Test plan 2",
      limits: { members: null },
    });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.data.limits.members, null);
    assert.equal(res.body.data.limits.loyalty, true);
  });

  it("needs an approval to change a price", async () => {
    const body = { monthlyPriceCents: 900 };
    const first = await admin("patch", `/plans/${state.planId}`).send(body);
    assert.equal(first.status, 202, JSON.stringify(first.body));
    const { id } = first.body.data.approval;

    const approved = await as("post", `/auth/approvals/${id}/approve`).send({
      method: "AUTHENTICATOR_APP",
      code: await freshAppCode(),
    });
    assert.equal(approved.status, 200, JSON.stringify(approved.body));

    const other = await admin("patch", `/plans/${state.planId}`).send({
      monthlyPriceCents: 100,
      approvalId: id,
    });
    assert.equal(other.status, 403);
    assert.equal(other.body.error.code, "APPROVAL_REQUIRED");
  });

  it("applies the approved price", async () => {
    const body = { monthlyPriceCents: 900 };
    const first = await admin("patch", `/plans/${state.planId}`).send(body);
    const { id } = first.body.data.approval;
    await as("post", `/auth/approvals/${id}/approve`).send({
      method: "AUTHENTICATOR_APP",
      code: await freshAppCode(),
    });
    const done = await admin("patch", `/plans/${state.planId}`).send({
      ...body,
      approvalId: id,
    });
    assert.equal(done.status, 200, JSON.stringify(done.body));
    assert.equal(done.body.data.monthlyPriceCents, 900);

    const audit = await getPrisma().auditLog.findFirst({
      where: { action: "plan.updated", targetId: state.planId },
      orderBy: { occurredAt: "desc" },
    });
    assert.deepEqual(audit.changes.monthlyPriceCents, { from: 700, to: 900 });
  });

  it("archives, restores and deletes", async () => {
    const archived = await admin("post", `/plans/${state.planId}/archive`);
    assert.equal(archived.status, 200);
    assert.equal(archived.body.data.status, "ARCHIVED");
    const twice = await admin("post", `/plans/${state.planId}/archive`);
    assert.equal(twice.status, 409);

    const restored = await admin("post", `/plans/${state.planId}/restore`);
    assert.equal(restored.body.data.status, "ACTIVE");

    const deleted = await admin("delete", `/plans/${state.planId}`);
    assert.equal(deleted.status, 204);
    const gone = await admin("get", `/plans/${state.planId}`);
    assert.equal(gone.status, 404);
  });
});
