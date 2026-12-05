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

// The address lookup is a third-party service: answer from here instead.
const geocoder = require("../src/lib/geocoder");
const geocode = mock.method(geocoder, "geocode", ({ address }) =>
  Promise.resolve(
    address
      ? { latitude: -1.6792, longitude: 29.2228, precision: "ADDRESS" }
      : { latitude: -1.6585, longitude: 29.2205, precision: "CITY" },
  ),
);

const request = require("supertest");
const app = require("../app");
const { getPrisma, disconnectPrisma } = require("../src/lib/database");
const { hashPassword } = require("../src/modules/auth/utils/password");
const { TEST_PLAN, ensureTestPlan } = require("./helpers/plans");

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
  planKey: TEST_PLAN,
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
    await ensureTestPlan(prisma);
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

    // The business starts with one location: the same place.
    const [first] = await getPrisma().establishment.findMany({
      where: { companyId },
    });
    assert.equal(first.name, "Hôtel Kivu");
    assert.equal(first.type, "HOTEL");
    assert.equal(first.city, "Goma");
    assert.equal(first.geoPrecision, "CITY");
    assert.equal(first.latitude, -1.6585);
    assert.deepEqual(geocode.mock.calls.at(-1).arguments[0], {
      address: undefined,
      city: "Goma",
      country: "CD",
    });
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

  it("updates the company profile and records it", async () => {
    const res = await as("owner", "patch", `/companies/${companyId}`).send({
      name: "Hôtel Kivu Lodge",
      address: "Avenue du Lac 12",
      contactEmail: "reception@kivu.test",
    });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.data.name, "Hôtel Kivu Lodge");
    assert.equal(res.body.data.role, "OWNER");

    const cleared = await as("owner", "patch", `/companies/${companyId}`).send({
      address: "",
    });
    assert.equal(cleared.body.data.address, null);

    const log = await getPrisma().auditLog.findFirst({
      where: { companyId, action: "company.updated" },
      orderBy: { occurredAt: "asc" },
    });
    assert.equal(log.actorUserId, ids.owner);
    assert.deepEqual(log.changes.name, {
      from: "Hôtel Kivu",
      to: "Hôtel Kivu Lodge",
    });
  });

  it("refuses bad company changes", async () => {
    const path = `/companies/${companyId}`;
    for (const body of [
      {},
      { country: "KE" }, // can't change
      { currency: "CDF" }, // can't change
      { name: "" },
      { timezone: "Africa/Nairobi" }, // not a DRC zone
    ]) {
      const res = await as("owner", "patch", path).send(body);
      assert.equal(res.status, 422, JSON.stringify(body));
    }

    const other = await as("stranger", "patch", path).send({ name: "Mine" });
    assert.equal(other.status, 404);
  });

  it("manages establishments", async () => {
    const base = `/companies/${companyId}/establishments`;

    const first = await as("owner", "post", base).send({
      name: "Restaurant du Lac",
      type: "RESTAURANT",
    });
    assert.equal(first.status, 201, JSON.stringify(first.body));
    assert.equal(first.body.data.city, "Goma"); // the company's city
    assert.equal(first.body.data.isActive, true);
    const establishmentId = first.body.data.id;

    const twin = await as("owner", "post", base).send({
      name: "Restaurant du Lac",
      type: "BAR",
    });
    assert.equal(twin.status, 409);
    assert.equal(twin.body.error.code, "ESTABLISHMENT_EXISTS");

    await as("owner", "post", base).send({ name: "Bar Panorama", type: "BAR" });

    const closed = await as(
      "owner",
      "patch",
      `${base}/${establishmentId}`,
    ).send({ isActive: false, phone: "" });
    assert.equal(closed.status, 200);
    assert.equal(closed.body.data.isActive, false);

    // A new address is looked up again; other changes keep the position.
    const calls = geocode.mock.callCount();
    const moved = await as("owner", "patch", `${base}/${establishmentId}`).send(
      { address: "Avenue du Lac 12" },
    );
    assert.equal(moved.body.data.geoPrecision, "ADDRESS");
    assert.equal(moved.body.data.longitude, 29.2228);
    assert.equal(geocode.mock.callCount(), calls + 1);
    await as("owner", "patch", `${base}/${establishmentId}`).send({
      name: "Restaurant du Lac",
    });
    assert.equal(geocode.mock.callCount(), calls + 1);

    // The first location (created with the business) and the two added.
    const all = await as("owner", "get", base);
    assert.equal(all.body.data.length, 3);
    const open = await as("owner", "get", `${base}?active=true`);
    assert.deepEqual(
      open.body.data.map((e) => e.name),
      ["Bar Panorama", "Hôtel Kivu"],
    );

    const one = await as("owner", "get", `${base}/${establishmentId}`);
    assert.equal(one.body.data.name, "Restaurant du Lac");

    const missing = await as("owner", "get", `${base}/${randomUUID()}`);
    assert.equal(missing.status, 404);
    assert.equal(missing.body.error.code, "ESTABLISHMENT_NOT_FOUND");

    const other = await as("stranger", "get", base);
    assert.equal(other.status, 404);
  });

  it("shows the company's audit log", async () => {
    const res = await as("owner", "get", `/companies/${companyId}/audit-logs`);
    assert.equal(res.status, 200);
    const actions = res.body.data.map((row) => row.action);
    assert.ok(actions.includes("company.created"));
    assert.ok(actions.includes("establishment.updated"));
    assert.equal(res.body.data[0].actor.id, ids.owner);
    assert.ok(res.body.meta.total >= 5);

    const other = await as(
      "stranger",
      "get",
      `/companies/${companyId}/audit-logs`,
    );
    assert.equal(other.status, 404);
  });

  it("keeps the only owner from deleting their account", async () => {
    const res = await as("owner", "delete", "/auth/account").send({
      confirm: "DELETE",
    });
    assert.equal(res.status, 409, JSON.stringify(res.body));
    assert.equal(res.body.error.code, "COMPANY_OWNER");
    assert.ok(res.body.error.details.companies.some((c) => c.id === companyId));

    const still = await getPrisma().user.findUnique({
      where: { id: ids.owner },
    });
    assert.ok(still);
  });
});
