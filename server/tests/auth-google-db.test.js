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

const queues = require("../src/queues");
mock.method(queues, "enqueue", () => Promise.resolve({ id: "1" }));

const google = require("../src/lib/google");
let profile;
mock.method(google, "exchangeCode", () => Promise.resolve(profile));

const request = require("supertest");
const app = require("../app");
const { getPrisma, disconnectPrisma } = require("../src/lib/database");

const tag = randomUUID();
const emails = [];
const newEmail = (label) => {
  const email = `google-${label}-${tag}@test.marketflows.com`;
  emails.push(email);
  return email;
};

const signIn = () =>
  request(app)
    .post("/api/v1/auth/google")
    .send({
      code: "4/0Atest-code",
      codeVerifier: "a".repeat(43),
      redirectUri: "http://127.0.0.1:53682",
      device: { id: randomUUID(), name: "CI", platform: "linux" },
    });

const findUser = (email) =>
  getPrisma().user.findUnique({
    where: { email },
    select: {
      status: true,
      passwordHash: true,
      emailVerifiedAt: true,
      oauthAccounts: { select: { provider: true, providerAccountId: true } },
    },
  });

describe("Google sign-in against a real database", { skip: !hasDb }, () => {
  after(async () => {
    await getPrisma().user.deleteMany({ where: { email: { in: emails } } });
    await disconnectPrisma();
  });

  it("creates a verified account without a password", async () => {
    const email = newEmail("new");
    profile = { sub: `sub-new-${tag}`, email, name: "New User" };

    const res = await signIn();

    assert.equal(res.status, 200);
    assert.equal(res.body.data.isNewUser, true);
    assert.ok(res.body.data.tokens.accessToken);
    const user = await findUser(email);
    assert.equal(user.status, "ACTIVE");
    assert.equal(user.passwordHash, null);
    assert.ok(user.emailVerifiedAt);
    assert.equal(user.oauthAccounts[0].provider, "GOOGLE");
  });

  it("signs the same Google account in again", async () => {
    const res = await signIn();

    assert.equal(res.status, 200);
    assert.equal(res.body.data.isNewUser, false);
  });

  it("finds the account by sub even if the Google email changed", async () => {
    profile = { ...profile, email: newEmail("renamed") };
    const res = await signIn();

    assert.equal(res.status, 200);
    assert.equal(res.body.data.isNewUser, false);
  });

  it("links Google to an existing password account", async () => {
    const email = newEmail("existing");
    await getPrisma().user.create({
      data: { name: "Existing", email, passwordHash: "x", status: "ACTIVE" },
    });
    profile = { sub: `sub-existing-${tag}`, email, name: "Existing" };

    const res = await signIn();

    assert.equal(res.status, 200);
    assert.equal(res.body.data.isNewUser, false);
    const user = await findUser(email);
    assert.equal(user.passwordHash, "x");
    assert.equal(user.oauthAccounts.length, 1);
  });

  it("activates a pending account and drops its password", async () => {
    const email = newEmail("pending");
    await request(app)
      .post("/api/v1/auth/register")
      .send({ name: "Pending", email, password: "Integration-Pass-01" });
    profile = { sub: `sub-pending-${tag}`, email, name: "Pending" };

    const res = await signIn();

    assert.equal(res.status, 200);
    const user = await findUser(email);
    assert.equal(user.status, "ACTIVE");
    assert.equal(user.passwordHash, null);
  });

  it("refuses a suspended account", async () => {
    const email = newEmail("suspended");
    await getPrisma().user.create({
      data: { name: "Suspended", email, status: "SUSPENDED" },
    });
    profile = { sub: `sub-suspended-${tag}`, email, name: "Suspended" };

    const res = await signIn();

    assert.equal(res.status, 403);
    assert.equal(res.body.error.code, "ACCOUNT_SUSPENDED");
  });
});
