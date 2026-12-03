require("./helpers/setup");
const hasDb = Boolean(process.env.TEST_DATABASE_URL);
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "";
process.env.AUTH_ACCESS_TOKEN_SECRET = Buffer.alloc(32, 7).toString("base64");
process.env.AUTH_OTP_PEPPER = Buffer.alloc(32, 9).toString("base64");
process.env.AUTH_MFA_ENCRYPTION_KEY = Buffer.alloc(32, 5).toString("base64");
process.env.AUTH_RATE_LIMIT_MAX = "1000";
process.env.REGISTER_RATE_LIMIT_MAX = "1000";
process.env.GEOIP_DB_PATH = "";

const { randomUUID } = require("node:crypto");
const { describe, it, before, after, mock } = require("node:test");
const assert = require("node:assert/strict");

const queues = require("../src/queues");
const enqueue = mock.method(queues, "enqueue", () =>
  Promise.resolve({ id: "1" }),
);

const request = require("supertest");
const app = require("../app");
const { getPrisma, disconnectPrisma } = require("../src/lib/database");
const { hashPassword } = require("../src/modules/auth/utils/password");
const totp = require("../src/modules/auth/utils/totp");
const {
  recordEvent,
  verifyChain,
} = require("../src/modules/security/security.service");
const { ROLES } = require("../src/modules/admin/admin.roles");

const PASSWORD = "Integration-Pass-01";
const run = randomUUID().slice(0, 8);
const emails = {
  admin: `admin-${run}@test.marketflows.com`,
  target: `target-${run}@test.marketflows.com`,
  self: `self-${run}@test.marketflows.com`,
};
const ids = {};
const sessions = {};
const secrets = {};

const device = () => ({ id: randomUUID(), name: "CI", platform: "linux" });
const as = (who, method, path) =>
  request(app)
    [method](`/api/v1${path}`)
    .set("Authorization", `Bearer ${sessions[who].accessToken}`);
const admin = (method, path) => as("admin", method, `/admin${path}`);

const freshAppCode = async (who) => {
  await getPrisma().userMfaMethod.updateMany({
    where: { userId: ids[who] },
    data: { lastUsedStep: null },
  });
  return totp.generateCode(secrets[who]);
};

async function login(who) {
  let res = await request(app).post("/api/v1/auth/login").send({
    email: emails[who],
    password: PASSWORD,
    device: device(),
  });
  if (res.body.data?.mfaRequired) {
    res = await request(app)
      .post("/api/v1/auth/mfa/challenge/verify")
      .send({
        mfaToken: res.body.data.mfaToken,
        method: "AUTHENTICATOR_APP",
        code: await freshAppCode(who),
        device: device(),
      });
  }
  if (res.status === 200) {
    sessions[who] = {
      id: res.body.data.session.id,
      accessToken: res.body.data.tokens.accessToken,
    };
  }
  return res;
}

async function enableAuthenticator(who) {
  const setup = await as(who, "post", "/auth/mfa/authenticator/setup");
  secrets[who] = setup.body.data.secret;
  const res = await as(who, "post", "/auth/mfa/authenticator/enable").send({
    code: totp.generateCode(secrets[who]),
  });
  assert.equal(res.status, 200);
}

const events = (where) =>
  getPrisma().securityEvent.findMany({
    where,
    orderBy: [{ occurredAt: "asc" }, { seq: "asc" }],
  });
const lastEvent = async (event, where) =>
  (await events({ ...where, event })).at(-1);

const lastEmail = (template, to) =>
  enqueue.mock.calls.findLast(
    (c) => c.arguments[2]?.template === template && c.arguments[2]?.to === to,
  )?.arguments[2];

async function withApproval(method, path, body = {}) {
  const first = await admin(method, path).send(body);
  assert.equal(first.status, 202, JSON.stringify(first.body));
  assert.equal(first.body.data.approvalRequired, true);
  const { id } = first.body.data.approval;

  const early = await admin(method, path).send({ ...body, approvalId: id });
  assert.equal(early.status, 403);
  assert.equal(early.body.error.code, "APPROVAL_REQUIRED");

  const code = await freshAppCode("admin");
  const approved = await as(
    "admin",
    "post",
    `/auth/approvals/${id}/approve`,
  ).send({ method: "AUTHENTICATOR_APP", code });
  assert.equal(approved.status, 200);

  return await admin(method, path).send({ ...body, approvalId: id });
}

describe("admin tools against a real database", { skip: !hasDb }, () => {
  before(async () => {
    const prisma = getPrisma();
    const role = await prisma.role.findUnique({
      where: { key: ROLES.SYSTEM_ADMIN },
      select: { id: true },
    });
    const passwordHash = await hashPassword(PASSWORD);
    for (const who of Object.keys(emails)) {
      const user = await prisma.user.create({
        data: {
          name: `${who} user`,
          email: emails[who],
          status: "ACTIVE",
          emailVerifiedAt: new Date(),
          passwordHash,
          roleId: who === "admin" ? role.id : null,
        },
        select: { id: true },
      });
      ids[who] = user.id;
    }
  });

  after(async () => {
    await getPrisma().user.deleteMany({
      where: { email: { in: Object.values(emails) } },
    });
    await disconnectPrisma();
  });

  it("keeps admin tools from other users", async () => {
    assert.equal((await login("target")).status, 200);
    const res = await as("target", "get", "/admin/users");
    assert.equal(res.status, 403);
    assert.equal(res.body.error.code, "FORBIDDEN");

    const fail = await lastEvent("authz_fail", { userId: ids.target });
    assert.equal(fail.level, "CRITICAL");
    assert.deepEqual(fail.metadata, {
      path: "/api/v1/admin/users",
      required: "SYSTEM_ADMIN",
    });
  });

  it("needs a passkey or 2FA session for admin tools", async () => {
    assert.equal((await login("admin")).status, 200);
    const success = await lastEvent("authn_login_success", {
      userId: ids.admin,
    });
    assert.equal(success.deviceName, "CI");
    assert.ok(success.deviceId);

    const res = await admin("get", "/users");
    assert.equal(res.status, 403);
    assert.equal(res.body.error.code, "STRONG_AUTH_REQUIRED");

    await enableAuthenticator("admin");
    assert.equal((await login("admin")).status, 200);
    assert.equal((await admin("get", "/users")).status, 200);
  });

  it("lists and shows users", async () => {
    const list = await admin("get", `/users?search=${run}&sort=email`);
    assert.equal(list.status, 200);
    assert.deepEqual(
      list.body.data.map((u) => u.email),
      [emails.admin, emails.self, emails.target],
    );
    assert.equal(list.body.data[0].role, ROLES.SYSTEM_ADMIN);
    assert.equal(list.body.data[0].passwordHash, undefined);

    const admins = await admin("get", `/users?search=${run}&role=SYSTEM_ADMIN`);
    assert.deepEqual(
      admins.body.data.map((u) => u.id),
      [ids.admin],
    );

    const user = await admin("get", `/users/${ids.target}`);
    assert.equal(user.status, 200);
    assert.equal(user.body.data.hasPassword, true);
    assert.equal(user.body.data.passwordHash, undefined);
    assert.equal(user.body.data.mfa.enabled, false);
    assert.equal(user.body.data.sessions.length, 1);

    assert.equal((await admin("get", `/users/${randomUUID()}`)).status, 404);
  });

  it("refuses to act on the admin's own account", async () => {
    const res = await admin("post", `/users/${ids.admin}/suspend`).send({});
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, "CANNOT_TARGET_SELF");
  });

  it("suspends a user and ends their sessions", async () => {
    const targetSession = sessions.target.id;
    const res = await admin("post", `/users/${ids.target}/suspend`).send({
      reason: "Investigating",
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.user.status, "SUSPENDED");
    assert.equal(res.body.data.revokedSessions, 1);

    const event = await lastEvent("user_suspended", { userId: ids.target });
    assert.equal(event.actorUserId, ids.admin);
    assert.deepEqual(event.metadata, {
      reason: "Investigating",
      revokedSessions: 1,
    });

    assert.equal((await as("target", "get", "/auth/me")).status, 401);
    assert.equal((await as("target", "get", "/auth/me")).status, 401);
    const uses = await events({
      event: "session_use_after_expire",
      sessionId: targetSession,
    });
    assert.equal(uses.length, 1);
    assert.equal(uses[0].metadata.reason, "REVOKED");
    assert.equal(uses[0].deviceName, "CI");

    const again = await admin("post", `/users/${ids.target}/suspend`).send({});
    assert.equal(again.status, 409);

    const blocked = await login("target");
    assert.equal(blocked.status, 403);
    assert.equal(blocked.body.error.code, "ACCOUNT_SUSPENDED");
  });

  it("reactivates a user and ends their sessions on request", async () => {
    const res = await admin("post", `/users/${ids.target}/reactivate`);
    assert.equal(res.status, 200);
    assert.equal(res.body.data.status, "ACTIVE");
    assert.ok(await lastEvent("user_reactivated", { userId: ids.target }));
    assert.equal(
      (await admin("post", `/users/${ids.target}/reactivate`)).status,
      409,
    );

    assert.equal((await login("target")).status, 200);
    const revoke = await admin("delete", `/users/${ids.target}/sessions`);
    assert.equal(revoke.status, 200);
    assert.equal(revoke.body.data.revoked, 1);
    assert.equal((await as("target", "get", "/auth/me")).status, 401);
  });

  it("changes a role only after approval", async () => {
    const res = await withApproval("put", `/users/${ids.target}/role`, {
      role: ROLES.SYSTEM_ADMIN,
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.role, ROLES.SYSTEM_ADMIN);

    const change = await lastEvent("authz_change", { userId: ids.target });
    assert.equal(change.actorUserId, ids.admin);
    assert.deepEqual(change.metadata, { from: null, to: ROLES.SYSTEM_ADMIN });

    const same = await admin("put", `/users/${ids.target}/role`).send({
      role: ROLES.SYSTEM_ADMIN,
    });
    assert.equal(same.status, 409);

    const back = await withApproval("put", `/users/${ids.target}/role`, {
      role: null,
    });
    assert.equal(back.status, 200);
    assert.equal(back.body.data.role, null);
  });

  it("turns off a user's 2FA after approval", async () => {
    const off = await admin("post", `/users/${ids.target}/mfa/reset`).send({});
    assert.equal(off.status, 400);
    assert.equal(off.body.error.code, "MFA_NOT_ENABLED");

    assert.equal((await login("target")).status, 200);
    await enableAuthenticator("target");

    const res = await withApproval("post", `/users/${ids.target}/mfa/reset`, {
      reason: "Lost phone",
    });
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.data, { mfaEnabled: false });

    const reset = await lastEvent("authn_mfa_reset", { userId: ids.target });
    assert.equal(reset.actorUserId, ids.admin);
    assert.equal(reset.metadata.reason, "Lost phone");
    assert.equal(
      lastEmail("mfa-changed", emails.target).variables.action,
      "reset-by-admin",
    );
    const status = await as("target", "get", "/auth/mfa");
    assert.equal(status.body.data.enabled, false);
  });

  it("shows the security log and checks its hash chain", async () => {
    const list = await admin(
      "get",
      `/security-events?userId=${ids.target}&limit=100`,
    );
    assert.equal(list.status, 200);
    const names = list.body.data.map((e) => e.event);
    assert.ok(names.includes("user_suspended"));
    assert.ok(names.includes("authz_change"));
    const [newest, older] = list.body.data;
    assert.equal(typeof newest.seq, "string");
    assert.ok(BigInt(newest.seq) > BigInt(older.seq));
    assert.match(newest.hash, /^[0-9a-f]{64}$/);
    assert.equal(newest.prevHash, undefined);

    const critical = await admin(
      "get",
      `/security-events?userId=${ids.target}&level=CRITICAL`,
    );
    assert.deepEqual(
      critical.body.data.map((e) => e.event),
      ["authz_fail"],
    );

    const verify = await admin("get", "/security-events/verify");
    assert.equal(verify.status, 200);
    assert.equal(verify.body.data.valid, true);
    assert.equal(verify.body.data.broken, 0);

    await recordEvent("user_reactivated", { userId: ids.target });
    const after = await verifyChain();
    assert.equal(after.valid, true);
    assert.ok(BigInt(after.head.seq) > BigInt(verify.body.data.head.seq));
    assert.notEqual(after.head.hash, verify.body.data.head.hash);

    const row = await lastEvent("user_reactivated", { userId: ids.target });
    const previous = await getPrisma().securityEvent.findFirst({
      where: { seq: { lt: row.seq } },
      orderBy: { seq: "desc" },
      select: { hash: true },
    });
    assert.equal(row.prevHash, previous.hash);
  });

  it("keeps the last system admin", async (t) => {
    const others = await getPrisma().user.count({
      where: {
        id: { not: ids.admin },
        status: "ACTIVE",
        role: { key: ROLES.SYSTEM_ADMIN },
      },
    });
    if (others > 0) return t.skip("another system admin exists");

    const res = await as("admin", "delete", "/auth/account").send({
      confirm: "DELETE",
    });
    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, "LAST_ADMIN");
  });

  it("deletes a user after approval", async () => {
    const res = await withApproval("delete", `/users/${ids.target}`, {
      reason: "Requested by email",
    });
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.data, { deleted: true });

    assert.equal(
      await getPrisma().user.count({ where: { id: ids.target } }),
      0,
    );
    const deleted = await lastEvent("user_deleted", { userId: ids.target });
    assert.equal(deleted.actorUserId, ids.admin);
    assert.deepEqual(deleted.metadata, {
      by: "ADMIN",
      reason: "Requested by email",
    });
    assert.equal(
      lastEmail("account-deleted", emails.target).variables.by,
      "admin",
    );
    assert.equal((await admin("get", `/users/${ids.target}`)).status, 404);
  });

  it("lets users delete their own account", async () => {
    assert.equal((await login("self")).status, 200);

    const unconfirmed = await as("self", "delete", "/auth/account").send({});
    assert.equal(unconfirmed.status, 422);

    await getPrisma().authSession.update({
      where: { id: sessions.self.id },
      data: { authenticatedAt: new Date(Date.now() - 60 * 60 * 1000) },
    });
    const old = await as("self", "delete", "/auth/account").send({
      confirm: "DELETE",
    });
    assert.equal(old.status, 403);
    assert.equal(old.body.error.code, "REAUTH_REQUIRED");

    const reauth = await as("self", "post", "/auth/reauth").send({
      method: "PASSWORD",
      password: PASSWORD,
    });
    assert.equal(reauth.status, 200);

    const res = await as("self", "delete", "/auth/account").send({
      confirm: "DELETE",
    });
    assert.equal(res.status, 204);
    assert.equal(await getPrisma().user.count({ where: { id: ids.self } }), 0);
    const deleted = await lastEvent("user_deleted", { userId: ids.self });
    assert.equal(deleted.actorUserId, null);
    assert.equal(deleted.metadata.by, "SELF");
    assert.equal(
      lastEmail("account-deleted", emails.self).variables.by,
      "self",
    );
    assert.equal((await as("self", "get", "/auth/me")).status, 401);
  });
});
