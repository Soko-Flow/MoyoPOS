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
const { hashSubject } = require("../src/modules/security/security.service");
const approvals = require("../src/modules/auth/services/approval.service");

const PASSWORD = "Integration-Pass-01";
const email = `security-${randomUUID()}@test.marketflows.com`;
const unknownEmail = `nobody-${randomUUID()}@test.marketflows.com`;
const payout = {
  amount: 250000,
  currency: "USD",
  destination: { type: "mobile_money", number: "+250780000000" },
};
let userId;
let session;
let secret;

const device = () => ({ id: randomUUID(), name: "CI", platform: "linux" });
const api = (method, path) => request(app)[method](`/api/v1/auth${path}`);
const authed = (method, path) =>
  api(method, path).set("Authorization", `Bearer ${session.accessToken}`);

async function login(password = PASSWORD, loginEmail = email) {
  let res = await api("post", "/login").send({
    email: loginEmail,
    password,
    device: device(),
  });
  if (res.body.data?.mfaRequired) {
    res = await api("post", "/mfa/challenge/verify").send({
      mfaToken: res.body.data.mfaToken,
      method: "AUTHENTICATOR_APP",
      code: await freshAppCode(),
      device: device(),
    });
  }
  if (res.status === 200) {
    session = {
      id: res.body.data.session.id,
      accessToken: res.body.data.tokens.accessToken,
      refreshToken: res.body.data.tokens.refreshToken,
    };
  }
  return res;
}

const events = (where) =>
  getPrisma().securityEvent.findMany({
    where,
    orderBy: [{ occurredAt: "asc" }, { seq: "asc" }],
  });
const lastEvent = async (event, where = { userId }) =>
  (await events({ ...where, event })).at(-1);

const makeSessionOld = () =>
  getPrisma().authSession.update({
    where: { id: session.id },
    data: { authenticatedAt: new Date(Date.now() - 60 * 60 * 1000) },
  });

const freshAppCode = async () => {
  await getPrisma().userMfaMethod.updateMany({
    where: { userId },
    data: { lastUsedStep: null },
  });
  return totp.generateCode(secret);
};

const lastReauthCode = () =>
  enqueue.mock.calls.findLast(
    (c) =>
      c.arguments[2]?.template === "auth-code" &&
      c.arguments[2]?.purpose === "REAUTH",
  ).arguments[2].variables.code;

const requestPayout = (payload = payout) =>
  approvals.requestApproval({
    userId,
    sessionId: session.id,
    action: "payout.create",
    payload,
    summary: { amount: "2,500.00 USD", to: "Mobile money •••• 0000" },
  });

const runPayout = (approvalId, payload = payout) =>
  getPrisma().$transaction((tx) =>
    approvals.consumeApproval(tx, {
      approvalId,
      userId,
      sessionId: session.id,
      action: "payout.create",
      payload,
    }),
  );

describe("security events against a real database", { skip: !hasDb }, () => {
  before(async () => {
    const user = await getPrisma().user.create({
      data: {
        name: "Security User",
        email,
        status: "ACTIVE",
        emailVerifiedAt: new Date(),
        passwordHash: await hashPassword(PASSWORD),
      },
      select: { id: true },
    });
    userId = user.id;
  });

  after(async () => {
    await getPrisma().user.deleteMany({ where: { email } });
    await disconnectPrisma();
  });

  it("records failed sign-ins without storing unknown emails", async () => {
    assert.equal((await login("Wrong-Password-000")).status, 401);
    const fail = await lastEvent("authn_login_fail");
    assert.equal(fail.level, "WARN");
    assert.deepEqual(fail.metadata, {
      method: "PASSWORD",
      reason: "INVALID_CREDENTIALS",
    });
    assert.ok(fail.requestId);

    await login(PASSWORD, unknownEmail);
    const unknown = await lastEvent("authn_login_fail", {
      subjectHash: hashSubject(unknownEmail),
    });
    assert.equal(unknown.userId, null);
    assert.ok(
      !JSON.stringify({ ...unknown, seq: String(unknown.seq) }).includes(
        unknownEmail,
      ),
    );
  });

  it("records a sign-in and shows it on the Activity page", async () => {
    assert.equal((await login()).status, 200);
    const success = await lastEvent("authn_login_success");
    assert.equal(success.sessionId, session.id);
    assert.deepEqual(success.metadata, { method: "PASSWORD", mfa: false });

    const res = await authed("get", "/activity?limit=50");
    assert.equal(res.status, 200);
    assert.equal(res.body.meta.page, 1);
    const names = res.body.data.map((e) => e.event);
    assert.deepEqual(names.slice(0, 3), [
      "authn_login_successafterfail",
      "authn_login_success",
      "authn_login_fail",
    ]);
    assert.equal(res.body.data[0].current, true);
    assert.equal(res.body.data[0].details.method, "PASSWORD");
    assert.equal(res.body.data[0].details.failures, 1);
    assert.equal(res.body.data[1].details.method, "PASSWORD");
  });

  it("refuses to change or delete a recent event", async () => {
    const prisma = getPrisma();
    await assert.rejects(
      prisma.securityEvent.updateMany({
        where: { userId },
        data: { event: "edited" },
      }),
    );
    await assert.rejects(
      prisma.securityEvent.deleteMany({ where: { userId } }),
    );
  });

  it("asks an older session to confirm it's the user", async () => {
    await makeSessionOld();

    const res = await authed("delete", "/sessions");
    assert.equal(res.status, 403);
    assert.equal(res.body.error.code, "REAUTH_REQUIRED");
    assert.deepEqual(res.body.error.details.methods, ["PASSWORD", "EMAIL_OTP"]);
  });

  it("re-authenticates with the password", async () => {
    const wrong = await authed("post", "/reauth").send({
      method: "PASSWORD",
      password: "Wrong-Password-000",
    });
    assert.equal(wrong.status, 400);
    assert.equal(wrong.body.error.code, "INVALID_PASSWORD");
    assert.ok(await lastEvent("reauth_fail"));

    const res = await authed("post", "/reauth").send({
      method: "PASSWORD",
      password: PASSWORD,
    });
    assert.equal(res.status, 200);
    assert.ok(res.body.data.expiresAt > res.body.data.authenticatedAt);
    assert.equal(
      (await lastEvent("reauth_success")).metadata.method,
      "PASSWORD",
    );

    const revoke = await authed("delete", "/sessions");
    assert.equal(revoke.status, 200);
  });

  it("re-authenticates with an email code", async () => {
    await makeSessionOld();
    assert.equal((await authed("post", "/reauth/email")).status, 202);

    const res = await authed("post", "/reauth").send({
      method: "EMAIL_OTP",
      code: lastReauthCode(),
    });
    assert.equal(res.status, 200);
    assert.equal((await authed("delete", "/sessions")).status, 200);
  });

  it("records refresh token reuse as critical", async () => {
    const { refreshToken } = session;
    assert.equal(
      (await api("post", "/refresh").send({ refreshToken })).status,
      200,
    );
    assert.equal(
      (await api("post", "/refresh").send({ refreshToken })).status,
      401,
    );

    const reuse = await lastEvent("authn_token_reuse");
    assert.equal(reuse.level, "CRITICAL");
    assert.equal(reuse.sessionId, session.id);
    await login();
  });

  it("needs a passkey or authenticator app before approvals", async () => {
    await assert.rejects(requestPayout(), { code: "STRONG_AUTH_REQUIRED" });

    secret = (await authed("post", "/mfa/authenticator/setup")).body.data
      .secret;
    const enable = await authed("post", "/mfa/authenticator/enable").send({
      code: totp.generateCode(secret),
    });
    assert.equal(enable.status, 200);
    assert.equal(
      (await lastEvent("authn_mfa_enabled")).metadata.method,
      "AUTHENTICATOR_APP",
    );
  });

  it("approves an action once, for the exact payload", async () => {
    const approval = await requestPayout();
    assert.deepEqual(approval.methods, ["AUTHENTICATOR_APP"]);

    const shown = await authed("get", `/approvals/${approval.id}`);
    assert.equal(shown.status, 200);
    assert.equal(shown.body.data.status, "PENDING");
    assert.equal(shown.body.data.summary.amount, "2,500.00 USD");

    await assert.rejects(runPayout(approval.id), { code: "APPROVAL_REQUIRED" });

    const wrong = await authed(
      "post",
      `/approvals/${approval.id}/approve`,
    ).send({ method: "AUTHENTICATOR_APP", code: "000000" });
    assert.equal(wrong.status, 400);
    assert.equal(
      (await lastEvent("txn_auth_fail")).metadata.reason,
      "INVALID_CODE",
    );

    const ok = await authed("post", `/approvals/${approval.id}/approve`).send({
      method: "AUTHENTICATOR_APP",
      code: await freshAppCode(),
    });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.data.status, "APPROVED");

    await assert.rejects(
      runPayout(approval.id, { ...payout, amount: 999999 }),
      { code: "APPROVAL_REQUIRED" },
    );
    const tamper = await lastEvent("txn_auth_tamper");
    assert.equal(tamper.level, "CRITICAL");
    assert.equal(tamper.targetId, approval.id);

    await runPayout(approval.id);
    assert.ok(await lastEvent("txn_auth_used"));
    await assert.rejects(runPayout(approval.id), { code: "APPROVAL_REQUIRED" });
  });

  it("refuses an approval from another session", async () => {
    const approval = await requestPayout();
    await login();

    const res = await authed("post", `/approvals/${approval.id}/approve`).send({
      method: "AUTHENTICATOR_APP",
      code: await freshAppCode(),
    });
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, "APPROVAL_INVALID");
  });
});
