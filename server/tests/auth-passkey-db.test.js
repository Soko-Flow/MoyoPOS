require("./helpers/setup");
const hasDb = Boolean(process.env.TEST_DATABASE_URL);
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "";
process.env.AUTH_ACCESS_TOKEN_SECRET = Buffer.alloc(32, 7).toString("base64");
process.env.AUTH_OTP_PEPPER = Buffer.alloc(32, 9).toString("base64");
process.env.AUTH_RATE_LIMIT_MAX = "1000";
process.env.GEOIP_DB_PATH = "";
process.env.PASSKEY_RP_ID = "localhost";
process.env.PASSKEY_ORIGINS = "http://localhost:3000";

const { randomUUID, randomBytes } = require("node:crypto");
const { describe, it, before, after, mock } = require("node:test");
const assert = require("node:assert/strict");

const queues = require("../src/queues");
const enqueue = mock.method(queues, "enqueue", () =>
  Promise.resolve({ id: "1" }),
);

const webauthn = require("../src/lib/webauthn");
const credentialId = randomBytes(32).toString("base64url");
mock.method(webauthn, "verifyRegistration", () =>
  Promise.resolve({
    credentialId,
    publicKey: new Uint8Array([1, 2, 3]),
    counter: 0,
    transports: ["internal", "hybrid"],
    deviceType: "multiDevice",
    backedUp: true,
    aaguid: null,
  }),
);
mock.method(webauthn, "verifyAuthentication", () =>
  Promise.resolve({ newCounter: 5, backedUp: true }),
);

const request = require("supertest");
const app = require("../app");
const { getPrisma, disconnectPrisma } = require("../src/lib/database");
const { hashPassword } = require("../src/modules/auth/utils/password");
const {
  startSession,
} = require("../src/modules/auth/services/session.service");

const email = `passkey-${randomUUID()}@test.moyopos.com`;
const device = () => ({ id: randomUUID(), name: "CI", platform: "linux" });
const loginChallenges = [];
let userId;
let accessToken;
let webauthnUserId;
let passkeyId;

const authed = (req) => req.set("Authorization", `Bearer ${accessToken}`);

const registration = () => ({
  id: credentialId,
  rawId: credentialId,
  type: "public-key",
  clientExtensionResults: {},
  response: {
    clientDataJSON: "eyJ0eXBlIjoid2ViYXV0aG4uY3JlYXRlIn0",
    attestationObject: "o2NmbXRkbm9uZQ",
    transports: ["internal"],
  },
});

const assertion = (overrides = {}) => ({
  id: credentialId,
  rawId: credentialId,
  type: "public-key",
  clientExtensionResults: {},
  response: {
    clientDataJSON: "eyJ0eXBlIjoid2ViYXV0aG4uZ2V0In0",
    authenticatorData: "SZYN5YgO",
    signature: "MEUCIQ",
    userHandle: webauthnUserId,
  },
  ...overrides,
});

const registerOptions = () =>
  authed(request(app).post("/api/v1/auth/passkeys/register/options"));

const loginOptions = async () => {
  const res = await request(app).post("/api/v1/auth/passkeys/login/options");
  loginChallenges.push(res.body.data.challengeId);
  return res.body.data.challengeId;
};

const login = (challengeId, response = assertion()) =>
  request(app)
    .post("/api/v1/auth/passkeys/login/verify")
    .send({ challengeId, response, device: device() });

describe("passkeys against a real database", { skip: !hasDb }, () => {
  before(async () => {
    const user = await getPrisma().user.create({
      data: { name: "Passkey User", email, status: "ACTIVE" },
      select: { id: true, name: true, email: true },
    });
    userId = user.id;
    const session = await startSession(user, device(), {});
    accessToken = session.tokens.accessToken;
  });

  after(async () => {
    const prisma = getPrisma();
    await prisma.webAuthnChallenge.deleteMany({
      where: { id: { in: loginChallenges } },
    });
    await prisma.user.deleteMany({ where: { email } });
    await disconnectPrisma();
  });

  it("returns registration options tied to the account", async () => {
    const res = await registerOptions();

    assert.equal(res.status, 200);
    assert.ok(res.body.data.challengeId);
    assert.equal(res.body.data.options.rp.id, "localhost");
    const user = await getPrisma().user.findUnique({
      where: { id: userId },
      select: { webauthnUserId: true },
    });
    webauthnUserId = user.webauthnUserId;
    assert.equal(res.body.data.options.user.id, webauthnUserId);
  });

  it("adds a passkey and emails the user", async () => {
    const { challengeId } = (await registerOptions()).body.data;
    enqueue.mock.resetCalls();

    const res = await authed(
      request(app).post("/api/v1/auth/passkeys/register/verify"),
    ).send({ challengeId, response: registration(), name: "Windows Hello" });

    assert.equal(res.status, 201);
    assert.equal(res.body.data.name, "Windows Hello");
    assert.equal(res.body.data.synced, true);
    passkeyId = res.body.data.id;
    const payload = enqueue.mock.calls[0].arguments[2];
    assert.equal(payload.template, "passkey-changed");
    assert.equal(payload.variables.action, "added");

    const reused = await authed(
      request(app).post("/api/v1/auth/passkeys/register/verify"),
    ).send({ challengeId, response: registration() });
    assert.equal(reused.status, 400);
    assert.equal(reused.body.error.code, "PASSKEY_REGISTRATION_FAILED");
  });

  it("lists passkeys without key material", async () => {
    const res = await authed(request(app).get("/api/v1/auth/passkeys"));

    assert.equal(res.status, 200);
    assert.equal(res.body.data.length, 1);
    assert.equal(res.body.data[0].publicKey, undefined);
  });

  it("signs in with the passkey", async () => {
    const res = await login(await loginOptions());

    assert.equal(res.status, 200);
    assert.ok(res.body.data.tokens.accessToken);
    const session = await getPrisma().authSession.findUnique({
      where: { id: res.body.data.session.id },
      select: { authMethod: true },
    });
    assert.equal(session.authMethod, "PASSKEY");
    const passkey = await getPrisma().passkey.findUnique({
      where: { id: passkeyId },
      select: { counter: true, lastUsedAt: true },
    });
    assert.equal(passkey.counter, 5n);
    assert.ok(passkey.lastUsedAt);
  });

  it("refuses a reused sign-in challenge", async () => {
    const challengeId = await loginOptions();
    await login(challengeId);

    const res = await login(challengeId);
    assert.equal(res.status, 401);
    assert.equal(res.body.error.code, "PASSKEY_AUTH_FAILED");
  });

  it("refuses a user handle from another account", async () => {
    const response = assertion();
    response.response.userHandle = randomBytes(32).toString("base64url");

    const res = await login(await loginOptions(), response);
    assert.equal(res.status, 401);
  });

  it("refuses an unknown credential", async () => {
    const id = randomBytes(32).toString("base64url");
    const res = await login(await loginOptions(), assertion({ id, rawId: id }));

    assert.equal(res.status, 401);
  });

  it("refuses a registration challenge used for sign-in", async () => {
    const { challengeId } = (await registerOptions()).body.data;

    const res = await login(challengeId);
    assert.equal(res.status, 401);
  });

  it("refuses a suspended account", async () => {
    const prisma = getPrisma();
    await prisma.user.update({
      where: { id: userId },
      data: { status: "SUSPENDED" },
    });
    try {
      const res = await login(await loginOptions());
      assert.equal(res.status, 403);
      assert.equal(res.body.error.code, "ACCOUNT_SUSPENDED");
    } finally {
      await prisma.user.update({
        where: { id: userId },
        data: { status: "ACTIVE" },
      });
    }
  });

  it("keeps the only sign-in method", async () => {
    const res = await authed(
      request(app).delete(`/api/v1/auth/passkeys/${passkeyId}`),
    );
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, "LAST_SIGN_IN_METHOD");
  });

  it("removes the passkey so it can't sign in", async () => {
    await getPrisma().user.update({
      where: { id: userId },
      data: { passwordHash: await hashPassword("Integration-Pass-01") },
    });

    const res = await authed(
      request(app).delete(`/api/v1/auth/passkeys/${passkeyId}`),
    );
    assert.equal(res.status, 204);

    const again = await login(await loginOptions());
    assert.equal(again.status, 401);
  });
});
