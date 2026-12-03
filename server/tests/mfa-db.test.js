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

const PASSWORD = "Integration-Pass-01";
const WRONG_BACKUP = "AAAAA-AAAAA";
const email = `mfa-${randomUUID()}@test.marketflows.com`;
let userId;
let accessToken;
let secret;
let backupCodes;

const device = () => ({ id: randomUUID(), name: "CI", platform: "linux" });
const api = (method, path) => request(app)[method](`/api/v1/auth${path}`);
const authed = (method, path) =>
  api(method, path).set("Authorization", `Bearer ${accessToken}`);
const login = () =>
  api("post", "/login").send({ email, password: PASSWORD, device: device() });
const verify = (mfaToken, method, code) =>
  api("post", "/mfa/challenge/verify").send({
    mfaToken,
    method,
    code,
    device: device(),
  });

const freshAppCode = async () => {
  await getPrisma().userMfaMethod.updateMany({
    where: { userId },
    data: { lastUsedStep: null },
  });
  return totp.generateCode(secret);
};
const clearEmailCooldown = () =>
  getPrisma().emailChallenge.deleteMany({ where: { userId } });
const lastEmailCode = () =>
  enqueue.mock.calls.findLast((c) => c.arguments[2]?.template === "auth-code")
    .arguments[2].variables.code;
const lastMfaEmail = () =>
  enqueue.mock.calls.findLast((c) => c.arguments[2]?.template === "mfa-changed")
    .arguments[2].variables;

describe("two-factor sign-in against a real database", { skip: !hasDb }, () => {
  before(async () => {
    const user = await getPrisma().user.create({
      data: {
        name: "MFA User",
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

  it("signs in directly while 2FA is off", async () => {
    const res = await login();

    assert.equal(res.status, 200);
    assert.equal(res.body.data.mfaRequired, undefined);
    accessToken = res.body.data.tokens.accessToken;
  });

  it("sets up an authenticator app and returns backup codes once", async () => {
    const setup = await authed("post", "/mfa/authenticator/setup");
    assert.equal(setup.status, 200);
    secret = setup.body.data.secret;
    assert.ok(
      setup.body.data.otpauthUrl.startsWith("otpauth://totp/MarketFlow:"),
    );

    const wrong = await authed("post", "/mfa/authenticator/enable").send({
      code: totp.generateCode(secret, Date.now() - 120_000),
    });
    assert.equal(wrong.status, 400);
    assert.equal(wrong.body.error.code, "INVALID_CODE");

    const res = await authed("post", "/mfa/authenticator/enable").send({
      code: totp.generateCode(secret),
    });
    assert.equal(res.status, 200);
    backupCodes = res.body.data.recoveryCodes;
    assert.equal(backupCodes.length, 10);
    assert.equal(lastMfaEmail().action, "app-enabled");

    const status = await authed("get", "/mfa");
    assert.equal(status.body.data.authenticatorApp.enabled, true);
    assert.equal(status.body.data.recoveryCodesRemaining, 10);
  });

  it("asks for a second factor after the password", async () => {
    const res = await login();
    assert.equal(res.status, 200);
    assert.equal(res.body.data.mfaRequired, true);
    assert.equal(res.body.data.tokens, undefined);
    assert.deepEqual(res.body.data.methods, [
      "AUTHENTICATOR_APP",
      "RECOVERY_CODE",
    ]);

    const done = await verify(
      res.body.data.mfaToken,
      "AUTHENTICATOR_APP",
      await freshAppCode(),
    );
    assert.equal(done.status, 200);
    assert.ok(done.body.data.tokens.accessToken);
    const session = await getPrisma().authSession.findUnique({
      where: { id: done.body.data.session.id },
      select: { mfaVerifiedAt: true },
    });
    assert.ok(session.mfaVerifiedAt);
  });

  it("refuses an authenticator code that was already used", async () => {
    const code = await freshAppCode();
    const first = await verify(
      (await login()).body.data.mfaToken,
      "AUTHENTICATOR_APP",
      code,
    );
    assert.equal(first.status, 200);

    const again = await verify(
      (await login()).body.data.mfaToken,
      "AUTHENTICATOR_APP",
      code,
    );
    assert.equal(again.status, 400);
    assert.equal(again.body.error.code, "INVALID_CODE");
  });

  it("accepts each backup code once", async () => {
    const code = backupCodes[0].toLowerCase();
    const res = await verify(
      (await login()).body.data.mfaToken,
      "RECOVERY_CODE",
      code,
    );
    assert.equal(res.status, 200);
    assert.equal(res.body.data.recoveryCodesRemaining, 9);
    assert.equal(lastMfaEmail().action, "code-used");
    assert.equal(lastMfaEmail().remaining, 9);

    const again = await verify(
      (await login()).body.data.mfaToken,
      "RECOVERY_CODE",
      code,
    );
    assert.equal(again.status, 400);
  });

  it("locks the sign-in token after too many wrong codes", async () => {
    const { mfaToken } = (await login()).body.data;
    for (let i = 0; i < 5; i++) {
      const res = await verify(mfaToken, "RECOVERY_CODE", WRONG_BACKUP);
      assert.equal(res.status, 400);
    }

    const res = await verify(mfaToken, "RECOVERY_CODE", backupCodes[1]);
    assert.equal(res.status, 401);
    assert.equal(res.body.error.code, "MFA_TOKEN_INVALID");
  });

  it("turns on email codes and uses one to sign in", async () => {
    await clearEmailCooldown();
    assert.equal((await authed("post", "/mfa/email/code")).status, 202);
    const enable = await authed("post", "/mfa/email/enable").send({
      code: lastEmailCode(),
    });
    assert.equal(enable.status, 200);
    assert.equal(enable.body.data.recoveryCodes, null);

    const res = await login();
    assert.deepEqual(res.body.data.methods, [
      "AUTHENTICATOR_APP",
      "EMAIL_OTP",
      "RECOVERY_CODE",
    ]);
    assert.equal(res.body.data.emailCodeSent, false);

    await clearEmailCooldown();
    const sent = await api("post", "/mfa/challenge/email").send({
      mfaToken: res.body.data.mfaToken,
    });
    assert.equal(sent.status, 202);
    assert.equal(sent.body.data.sent, true);

    const done = await verify(
      res.body.data.mfaToken,
      "EMAIL_OTP",
      lastEmailCode(),
    );
    assert.equal(done.status, 200);
  });

  it("needs a valid code to turn the authenticator off", async () => {
    const refused = await authed("post", "/mfa/authenticator/disable").send({
      method: "RECOVERY_CODE",
      code: WRONG_BACKUP,
    });
    assert.equal(refused.status, 400);

    const res = await authed("post", "/mfa/authenticator/disable").send({
      method: "RECOVERY_CODE",
      code: backupCodes[2],
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.enabled, true);

    await clearEmailCooldown();
    const next = await login();
    assert.deepEqual(next.body.data.methods, ["EMAIL_OTP", "RECOVERY_CODE"]);
    assert.equal(next.body.data.emailCodeSent, true);
  });

  it("turns 2FA off with the last method and removes backup codes", async () => {
    await clearEmailCooldown();
    await authed("post", "/mfa/email/code");
    const res = await authed("post", "/mfa/email/disable").send({
      method: "EMAIL_OTP",
      code: lastEmailCode(),
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.enabled, false);

    const status = await authed("get", "/mfa");
    assert.equal(status.body.data.enabled, false);
    assert.equal(status.body.data.recoveryCodesRemaining, 0);
    assert.ok((await login()).body.data.tokens.accessToken);
  });

  it("only makes new backup codes while 2FA is on", async () => {
    const res = await authed("post", "/mfa/recovery-codes").send({
      method: "RECOVERY_CODE",
      code: WRONG_BACKUP,
    });
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, "MFA_NOT_ENABLED");
  });
});
