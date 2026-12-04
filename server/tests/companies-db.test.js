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
const { hashPassword } = require("../src/modules/auth/utils/password");

const PASSWORD = "Integration-Pass-01";
const run = randomUUID().slice(0, 8);
const emails = {
  owner: `owner-${run}@test.moyopos.com`,
  stranger: `stranger-${run}@test.moyopos.com`,
};
const ids = {};
const tokens = {};

const valid = {
  name: "Hôtel Kivu",
  businessType: "HOTEL",
  country: "cd",
  city: "Goma",
  currency: "USD",
  timezone: "Africa/Lubumbashi",
  contactEmail: "",
};

const as = (who, method, path) =>
  request(app)
    [method](`/api/v1${path}`)
    .set("Authorization", `Bearer ${tokens[who]}`);

describe("companies routes without a session", () => {
  it("needs a signed-in user", async () => {
    assert.equal((await request(app).get("/api/v1/companies")).status, 401);
    const res = await request(app).post("/api/v1/companies").send(valid);
    assert.equal(res.status, 401);
  });
});

describe("companies against a real database", { skip: !hasDb }, () => {
  let companyId;

  before(async () => {
    const prisma = getPrisma();
    const passwordHash = await hashPassword(PASSWORD);
    for (const who of Object.keys(emails)) {
      const user = await prisma.user.create({
        data: {
          name: `${who} user`,
          email: emails[who],
          status: "ACTIVE",
          emailVerifiedAt: new Date(),
          passwordHash,
        },
      });
      ids[who] = user.id;
      const res = await request(app)
        .post("/api/v1/auth/login")
        .send({
          email: emails[who],
          password: PASSWORD,
          device: { id: randomUUID(), name: "CI", platform: "linux" },
        });
      assert.equal(res.status, 200);
      tokens[who] = res.body.data.tokens.accessToken;
    }
  });

  after(async () => {
    const prisma = getPrisma();
    await prisma.company.deleteMany({
      where: { createdById: { in: Object.values(ids) } },
    });
    await prisma.user.deleteMany({
      where: { email: { in: Object.values(emails) } },
    });
    await disconnectPrisma();
  });

  it("gives the form options", async () => {
    const res = await as("owner", "get", "/companies/options");
    assert.equal(res.status, 200);
    assert.equal(res.body.data.countries.length, 23);
    const ke = res.body.data.countries.find((c) => c.code === "KE");
    assert.deepEqual(ke.currencies, ["KES", "USD"]);
    const xof = res.body.data.currencies.find((c) => c.code === "XOF");
    assert.equal(xof.decimals, 0);
  });

  it("rejects bad company data", async () => {
    const cases = [
      { ...valid, name: "" },
      { ...valid, businessType: "CASINO" },
      { ...valid, country: "XX" },
      { ...valid, country: "ZA" },
      { ...valid, currency: "EUR" },
      { ...valid, country: "KE", currency: "CDF" },
      { ...valid, timezone: "Africa/Nairobi" },
      { ...valid, timezone: "Mars/Olympus" },
      { ...valid, extra: true },
    ];
    for (const body of cases) {
      const res = await as("owner", "post", "/companies").send(body);
      assert.equal(res.status, 422, JSON.stringify(body));
    }
  });

  it("creates a company and makes the creator its owner", async () => {
    const res = await as("owner", "post", "/companies").send(valid);
    assert.equal(res.status, 201, JSON.stringify(res.body));
    const company = res.body.data;
    companyId = company.id;

    assert.equal(company.country, "CD");
    assert.equal(company.currency, "USD");
    assert.equal(company.contactEmail, null);
    assert.equal(company.status, "ACTIVE");
    assert.equal(company.role, "OWNER");
    assert.ok(company.permissions.includes("company.settings"));
    assert.equal(res.headers.location, `/api/v1/companies/${companyId}`);

    const member = await getPrisma().companyMember.findUnique({
      where: { companyId_userId: { companyId, userId: ids.owner } },
      include: { role: true },
    });
    assert.equal(member.role.key, "OWNER");
    assert.equal(member.status, "ACTIVE");

    const event = await getPrisma().securityEvent.findFirst({
      where: { event: "company_created", targetId: companyId },
    });
    assert.equal(event.userId, ids.owner);
  });

  it("lists the user's companies", async () => {
    const mine = await as("owner", "get", "/companies");
    assert.equal(mine.status, 200);
    assert.deepEqual(
      mine.body.data.map((c) => [c.id, c.role]),
      [[companyId, "OWNER"]],
    );

    const theirs = await as("stranger", "get", "/companies");
    assert.deepEqual(theirs.body.data, []);
  });

  it("accepts the local currency", async () => {
    const res = await as("owner", "post", "/companies").send({
      ...valid,
      name: "Duka Nairobi",
      country: "KE",
      currency: "kes",
      timezone: "Africa/Nairobi",
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(res.body.data.currency, "KES");
  });

  it("shows the company to its members only", async () => {
    const own = await as("owner", "get", `/companies/${companyId}`);
    assert.equal(own.status, 200);
    assert.equal(own.body.data.name, "Hôtel Kivu");

    const other = await as("stranger", "get", `/companies/${companyId}`);
    assert.equal(other.status, 404);
    assert.equal(other.body.error.code, "COMPANY_NOT_FOUND");

    const fail = await getPrisma().securityEvent.findFirst({
      where: { event: "authz_fail", userId: ids.stranger, targetId: companyId },
    });
    assert.equal(fail.metadata.required, "COMPANY_MEMBER");

    const junk = await as("owner", "get", "/companies/not-a-uuid");
    assert.equal(junk.status, 404);
  });

  it("blocks a suspended company", async () => {
    await getPrisma().company.update({
      where: { id: companyId },
      data: { status: "SUSPENDED", suspendedAt: new Date() },
    });
    const res = await as("owner", "get", `/companies/${companyId}`);
    assert.equal(res.status, 403);
    assert.equal(res.body.error.code, "COMPANY_SUSPENDED");
  });
});
