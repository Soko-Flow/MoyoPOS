require("./helpers/setup");
const hasDb = Boolean(process.env.TEST_DATABASE_URL);
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "";
process.env.AUTH_ACCESS_TOKEN_SECRET = Buffer.alloc(32, 7).toString("base64");
process.env.AUTH_OTP_PEPPER = Buffer.alloc(32, 9).toString("base64");
process.env.AUTH_MFA_ENCRYPTION_KEY = Buffer.alloc(32, 5).toString("base64");
process.env.AUTH_RATE_LIMIT_MAX = "1000";
process.env.GEOIP_DB_PATH = "";
// The real limit: one business per account.
process.env.COMPANY_MAX_PER_USER = "1";

const { randomUUID } = require("node:crypto");
const { describe, it, before, after, mock } = require("node:test");
const assert = require("node:assert/strict");

const queues = require("../src/queues");
mock.method(queues, "enqueue", () => Promise.resolve({ id: "1" }));
const geocoder = require("../src/lib/geocoder");
mock.method(geocoder, "geocode", () => Promise.resolve(null));

const { getPrisma, disconnectPrisma } = require("../src/lib/database");
const request = require("supertest");
const app = require("../app");
const { hashPassword } = require("../src/modules/auth/utils/password");

const PASSWORD = "Integration-Pass-01";
const run = randomUUID().slice(0, 8);
const email = `onboarding-${run}@test.moyopos.com`;
const plans = { trial: `trial-${run}`, single: `single-${run}` };
const state = {};

const as = (method, path) =>
  request(app)
    [method](`/api/v1${path}`)
    .set("Authorization", `Bearer ${state.token}`);
const business = (overrides = {}) => ({
  name: `Onboarding ${run}`,
  businessType: "SHOP",
  country: "CD",
  city: "Goma",
  currency: "CDF",
  secondaryCurrencies: ["USD"],
  timezone: "Africa/Lubumbashi",
  ...overrides,
});

describe("onboarding against a real database", { skip: !hasDb }, () => {
  before(async () => {
    const prisma = getPrisma();
    await prisma.plan.createMany({
      data: [
        {
          key: plans.trial,
          name: `Trial ${run}`,
          monthlyPriceCents: 1000,
          trialDays: 14,
          isPublic: true,
          sortOrder: 950,
          // One currency only: choosing it removes the extra currencies.
          limits: { establishments: 1, secondaryCurrencies: false },
        },
        {
          key: plans.single,
          name: `Single ${run}`,
          monthlyPriceCents: 500,
          trialDays: 0,
          isPublic: true,
          sortOrder: 951,
          limits: { establishments: 1 },
        },
      ],
    });
    const user = await prisma.user.create({
      data: {
        name: "Onboarding owner",
        email,
        status: "ACTIVE",
        emailVerifiedAt: new Date(),
        passwordHash: await hashPassword(PASSWORD),
      },
    });
    state.userId = user.id;
    const login = await request(app)
      .post("/api/v1/auth/login")
      .send({
        email,
        password: PASSWORD,
        device: { id: randomUUID(), name: "CI", platform: "linux" },
      });
    assert.equal(login.status, 200);
    state.token = login.body.data.tokens.accessToken;
  });

  after(async () => {
    const prisma = getPrisma();
    await prisma.company.deleteMany({ where: { createdById: state.userId } });
    await prisma.plan.deleteMany({
      where: { key: { in: Object.values(plans) } },
    });
    await prisma.user.deleteMany({ where: { email } });
    await disconnectPrisma();
  });

  it("creates a business without a plan", async () => {
    const res = await as("post", "/companies").send(business());
    assert.equal(res.status, 201, JSON.stringify(res.body));
    state.companyId = res.body.data.id;

    const got = await as("get", `/companies/${state.companyId}/subscription`);
    assert.equal(got.status, 200);
    assert.equal(got.body.data, null);

    const list = await as("get", "/companies");
    assert.equal(list.body.data.length, 1);
    assert.equal(list.body.data[0].billing, null);
  });

  it("keeps the business closed to changes until a plan is chosen", async () => {
    const res = await as("patch", `/companies/${state.companyId}`).send({
      city: "Bukavu",
    });
    assert.equal(res.status, 403);
    assert.equal(res.body.error.code, "SUBSCRIPTION_REQUIRED");

    const read = await as("get", `/companies/${state.companyId}`);
    assert.equal(read.status, 200);
  });

  it("allows one business per account", async () => {
    const res = await as("post", "/companies").send(
      business({ name: `Second ${run}` }),
    );
    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, "COMPANY_LIMIT");
  });

  it("starts the chosen plan with the owner's trial", async () => {
    const res = await as(
      "post",
      `/companies/${state.companyId}/subscription`,
    ).send({ planKey: plans.trial });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(res.body.data.status, "TRIALING");
    assert.equal(res.body.data.plan.key, plans.trial);

    // The plan has one currency only, so the extra one is gone.
    const company = await as("get", `/companies/${state.companyId}`);
    assert.deepEqual(company.body.data.secondaryCurrencies, []);

    const options = await as("get", "/companies/options");
    assert.equal(options.body.data.trialAvailable, false);

    const list = await as("get", "/companies");
    assert.deepEqual(list.body.data[0].billing, {
      status: "TRIALING",
      access: "FULL",
    });

    const patched = await as("patch", `/companies/${state.companyId}`).send({
      city: "Bukavu",
    });
    assert.equal(patched.status, 200);
  });

  it("refuses a second first plan", async () => {
    const res = await as(
      "post",
      `/companies/${state.companyId}/subscription`,
    ).send({ planKey: plans.single });
    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, "SUBSCRIPTION_EXISTS");
  });
});
