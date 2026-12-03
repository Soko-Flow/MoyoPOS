require("./helpers/setup");
const hasDb = Boolean(process.env.TEST_DATABASE_URL);
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "";
process.env.AUTH_ACCESS_TOKEN_SECRET = Buffer.alloc(32, 7).toString("base64");
process.env.AUTH_OTP_PEPPER = Buffer.alloc(32, 9).toString("base64");
process.env.AUTH_RATE_LIMIT_MAX = "1000";
process.env.REGISTER_RATE_LIMIT_MAX = "1000";
process.env.GEOIP_DB_PATH = "";

const { randomUUID } = require("node:crypto");
const { describe, it, after, mock } = require("node:test");
const assert = require("node:assert/strict");

const sent = [];
const queues = require("../src/queues");
mock.method(queues, "enqueue", (queue, name, data) => {
  sent.push(data);
  return Promise.resolve({ id: String(sent.length) });
});

const request = require("supertest");
const app = require("../app");
const { getPrisma, disconnectPrisma } = require("../src/lib/database");

const email = `auth-db-${randomUUID()}@test.marketflows.com`;
const passwords = ["Integration-Pass-01", "Integration-Pass-02"];
const device = (id = randomUUID()) => ({ id, name: "CI", platform: "linux" });

const lastCode = (purpose) =>
  sent.findLast((d) => d.to === email && d.purpose === purpose)?.variables.code;
const newDeviceEmails = () =>
  sent.filter((d) => d.to === email && d.template === "new-device").length;

const bearer = (tokens) => ({
  Authorization: `Bearer ${tokens.accessToken}`,
});
const me = (tokens) => request(app).get("/api/v1/auth/me").set(bearer(tokens));
const login = (password, dev) =>
  request(app)
    .post("/api/v1/auth/login")
    .send({ email, password, device: dev });

describe("auth against a real database", { skip: !hasDb }, () => {
  const deviceA = device();
  let password = passwords[0];
  let tokensA;
  let tokensB;

  after(async () => {
    await getPrisma().user.deleteMany({ where: { email } });
    await disconnectPrisma();
  });

  it("registers and emails a verification code", async () => {
    const res = await request(app)
      .post("/api/v1/auth/register")
      .send({ name: "CI User", email, password });

    assert.equal(res.status, 202);
    assert.match(lastCode("REGISTER"), /^\d{6}$/);
  });

  it("does not send another code within the cooldown", async () => {
    const before = sent.length;
    const res = await request(app)
      .post("/api/v1/auth/resend-code")
      .send({ email });

    assert.equal(res.status, 202);
    assert.equal(sent.length, before);
  });

  it("refuses login until the email is verified", async () => {
    const res = await login(password, deviceA);

    assert.equal(res.status, 403);
    assert.equal(res.body.error.code, "EMAIL_NOT_VERIFIED");
  });

  it("rejects a wrong code", async () => {
    const code = lastCode("REGISTER") === "000000" ? "111111" : "000000";
    const res = await request(app)
      .post("/api/v1/auth/verify-email")
      .send({ email, code, device: deviceA });

    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, "INVALID_CODE");
  });

  it("verifies the email and signs in without a new-device email", async () => {
    const res = await request(app)
      .post("/api/v1/auth/verify-email")
      .send({ email, code: lastCode("REGISTER"), device: deviceA });

    assert.equal(res.status, 200);
    assert.equal(res.headers["cache-control"], "no-store");
    tokensA = res.body.data.tokens;
    assert.equal((await me(tokensA)).body.data.email, email);
    assert.equal(newDeviceEmails(), 0);
  });

  it("rejects a wrong password with a generic error", async () => {
    const res = await login("Wrong-Password-000", deviceA);

    assert.equal(res.status, 401);
    assert.equal(res.body.error.code, "INVALID_CREDENTIALS");
  });

  it("emails when a second device signs in", async () => {
    const res = await login(password, device());

    assert.equal(res.status, 200);
    tokensB = res.body.data.tokens;
    assert.equal(newDeviceEmails(), 1);
  });

  it("lists both sessions and marks the current one", async () => {
    const res = await request(app)
      .get("/api/v1/auth/sessions")
      .set(bearer(tokensA));

    assert.equal(res.status, 200);
    assert.equal(res.body.data.length, 2);
    assert.equal(res.body.data.filter((s) => s.current).length, 1);
  });

  it("rotates refresh tokens and revokes the session on reuse", async () => {
    const old = tokensB.refreshToken;
    const rotated = await request(app)
      .post("/api/v1/auth/refresh")
      .send({ refreshToken: old });

    assert.equal(rotated.status, 200);
    assert.notEqual(rotated.body.data.tokens.refreshToken, old);

    const reused = await request(app)
      .post("/api/v1/auth/refresh")
      .send({ refreshToken: old });

    assert.equal(reused.status, 401);
    assert.equal(reused.body.error.code, "INVALID_REFRESH_TOKEN");
    assert.equal((await me(rotated.body.data.tokens)).status, 401);
  });

  it("revokes another session by id", async () => {
    tokensB = (await login(password, device())).body.data.tokens;
    const list = await request(app)
      .get("/api/v1/auth/sessions")
      .set(bearer(tokensA));
    const other = list.body.data.find((s) => !s.current);

    const res = await request(app)
      .delete(`/api/v1/auth/sessions/${other.id}`)
      .set(bearer(tokensA));

    assert.equal(res.status, 204);
    assert.equal((await me(tokensB)).status, 401);
  });

  it("changes the password and signs out only the other devices", async () => {
    tokensB = (await login(password, device())).body.data.tokens;

    const wrong = await request(app)
      .post("/api/v1/auth/change-password")
      .set(bearer(tokensA))
      .send({
        currentPassword: "Wrong-Password-000",
        newPassword: passwords[1],
      });
    assert.equal(wrong.status, 400);
    assert.equal(wrong.body.error.code, "INVALID_PASSWORD");

    const res = await request(app)
      .post("/api/v1/auth/change-password")
      .set(bearer(tokensA))
      .send({ currentPassword: password, newPassword: passwords[1] });

    assert.equal(res.status, 200);
    assert.equal(res.body.data.revokedSessions, 1);
    assert.equal((await me(tokensA)).status, 200);
    assert.equal((await me(tokensB)).status, 401);
    password = passwords[1];
  });

  it("resets the password and signs out every device", async () => {
    const forgot = await request(app)
      .post("/api/v1/auth/forgot-password")
      .send({ email });
    assert.equal(forgot.status, 202);

    const res = await request(app)
      .post("/api/v1/auth/reset-password")
      .send({
        email,
        code: lastCode("RESET_PASSWORD"),
        newPassword: passwords[0],
      });

    assert.equal(res.status, 200);
    assert.equal((await me(tokensA)).status, 401);
    assert.equal((await login(password, deviceA)).status, 401);

    password = passwords[0];
    const fresh = await login(password, deviceA);
    assert.equal(fresh.status, 200);
    tokensA = fresh.body.data.tokens;
  });

  it("logs out with the refresh token", async () => {
    const res = await request(app)
      .post("/api/v1/auth/logout")
      .send({ refreshToken: tokensA.refreshToken });

    assert.equal(res.status, 204);
    assert.equal((await me(tokensA)).status, 401);
  });
});
