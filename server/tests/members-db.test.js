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
const enqueue = mock.method(queues, "enqueue", () =>
  Promise.resolve({ id: "1" }),
);
const geocoder = require("../src/lib/geocoder");
mock.method(geocoder, "geocode", () => Promise.resolve(null));

const request = require("supertest");
const app = require("../app");
const { getPrisma, disconnectPrisma } = require("../src/lib/database");
const { hashPassword } = require("../src/modules/auth/utils/password");
const { TEST_PLAN, ensureTestPlan } = require("./helpers/plans");

const PASSWORD = "Integration-Pass-01";
const NEW_PASSWORD = "Staff-Member-Pass-01";
const run = randomUUID().slice(0, 8);
const emails = {
  owner: `team-owner-${run}@test.moyopos.com`,
  manager: `team-manager-${run}@test.moyopos.com`,
  stranger: `team-stranger-${run}@test.moyopos.com`,
  cashier: `team-cashier-${run}@test.moyopos.com`,
  waiter: `team-waiter-${run}@test.moyopos.com`,
};
const ids = {};
const tokens = {};
const device = () => ({ id: randomUUID(), name: "CI", platform: "linux" });

const as = (who, method, path) =>
  request(app)
    [method](`/api/v1${path}`)
    .set("Authorization", `Bearer ${tokens[who]}`);

const lastEmail = (template, to) =>
  enqueue.mock.calls.findLast(
    (c) => c.arguments[2]?.template === template && c.arguments[2]?.to === to,
  )?.arguments[2];

const inviteToken = (to) =>
  lastEmail("company-invitation", to).variables.url.split("#")[1];

async function signIn(who, password = PASSWORD) {
  const res = await request(app)
    .post("/api/v1/auth/login")
    .send({ email: emails[who], password, device: device() });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  tokens[who] = res.body.data.tokens.accessToken;
}

describe(
  "members and invitations against a real database",
  { skip: !hasDb },
  () => {
    let companyId;
    let mainId;
    let barId;
    const team = (path = "") => `/companies/${companyId}${path}`;

    before(async () => {
      const prisma = getPrisma();
      await ensureTestPlan(prisma);
      const passwordHash = await hashPassword(PASSWORD);
      for (const who of ["owner", "manager", "stranger"]) {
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
        await signIn(who);
      }

      const company = await as("owner", "post", "/companies").send({
        name: "Hôtel Kivu",
        businessType: "HOTEL",
        country: "CD",
        city: "Goma",
        currency: "USD",
        timezone: "Africa/Lubumbashi",
        planKey: TEST_PLAN,
      });
      assert.equal(company.status, 201, JSON.stringify(company.body));
      companyId = company.body.data.id;
      const places = await as("owner", "get", team("/establishments"));
      mainId = places.body.data[0].id;
      const bar = await as("owner", "post", team("/establishments")).send({
        name: "Bar Panorama",
        type: "BAR",
      });
      barId = bar.body.data.id;
    });

    after(async () => {
      const prisma = getPrisma();
      const users = await prisma.user.findMany({
        where: { email: { in: Object.values(emails) } },
        select: { id: true },
      });
      await prisma.company.deleteMany({
        where: { createdById: { in: users.map((u) => u.id) } },
      });
      await prisma.company.deleteMany({ where: { id: companyId } });
      await prisma.user.deleteMany({
        where: { email: { in: Object.values(emails) } },
      });
      await disconnectPrisma();
    });

    it("lists the owner as the only member", async () => {
      const res = await as("owner", "get", team("/members"));
      assert.equal(res.status, 200);
      assert.equal(res.body.data.length, 1);
      const [owner] = res.body.data;
      assert.equal(owner.role, "OWNER");
      assert.equal(owner.allEstablishments, true);
      assert.equal(owner.hasPin, false);
      assert.equal(owner.pinHash, undefined);
    });

    it("keeps the team for members who may manage it", async () => {
      const res = await as("stranger", "get", team("/members"));
      assert.equal(res.status, 404);
    });

    it("checks the locations of an invitation", async () => {
      const unknown = await as("owner", "post", team("/invitations")).send({
        email: emails.cashier,
        role: "CASHIER",
        establishmentIds: [randomUUID()],
      });
      assert.equal(unknown.status, 400);
      assert.equal(unknown.body.error.code, "ESTABLISHMENT_NOT_FOUND");

      const none = await as("owner", "post", team("/invitations")).send({
        email: emails.cashier,
        role: "CASHIER",
      });
      assert.equal(none.status, 422);
    });

    it("invites by email, and a second invite replaces the first", async () => {
      const first = await as("owner", "post", team("/invitations")).send({
        email: emails.cashier.toUpperCase(),
        role: "ATTENDANT",
        allEstablishments: true,
      });
      assert.equal(first.status, 201, JSON.stringify(first.body));
      assert.equal(first.body.data.email, emails.cashier);
      assert.equal(first.body.data.emailQueued, true);
      const oldToken = inviteToken(emails.cashier);

      const email = lastEmail("company-invitation", emails.cashier);
      assert.equal(email.variables.company, "Hôtel Kivu");
      assert.equal(email.variables.inviter, "owner user");
      assert.equal(email.variables.role, "Attendant");

      const second = await as("owner", "post", team("/invitations")).send({
        email: emails.cashier,
        role: "CASHIER",
        establishmentIds: [barId],
      });
      assert.equal(second.status, 201);
      assert.equal(second.body.data.id, first.body.data.id);
      assert.equal(second.body.data.sendCount, 2);
      assert.deepEqual(
        second.body.data.establishments.map((e) => e.name),
        ["Bar Panorama"],
      );

      const old = await request(app)
        .post("/api/v1/invitations/lookup")
        .send({ token: oldToken });
      assert.equal(old.status, 404);
      assert.equal(old.body.error.code, "INVITATION_INVALID");

      const list = await as("owner", "get", team("/invitations"));
      assert.equal(list.body.data.length, 1);
      assert.equal(list.body.data[0].role, "CASHIER");
      assert.equal(list.body.data[0].expired, false);
    });

    it("waits before sending the same invitation again", async () => {
      const [invitation] = (await as("owner", "get", team("/invitations"))).body
        .data;
      const res = await as(
        "owner",
        "post",
        team(`/invitations/${invitation.id}/resend`),
      );
      assert.equal(res.status, 429);
      assert.equal(res.body.error.code, "INVITATION_RECENTLY_SENT");
    });

    it("shows the invitation to whoever has the link", async () => {
      const res = await request(app)
        .post("/api/v1/invitations/lookup")
        .send({ token: inviteToken(emails.cashier) });
      assert.equal(res.status, 200);
      assert.deepEqual(res.body.data.company, {
        name: "Hôtel Kivu",
        businessType: "HOTEL",
        city: "Goma",
      });
      assert.equal(res.body.data.role, "CASHIER");
      assert.deepEqual(res.body.data.establishments, ["Bar Panorama"]);
      assert.equal(res.body.data.account, "NEW");
      assert.equal(res.body.data.invitedBy, "owner user");
    });

    it("accepts with a new account, then signs in with its password", async () => {
      const token = inviteToken(emails.cashier);
      const res = await request(app).post("/api/v1/invitations/accept").send({
        token,
        name: "Amani Cashier",
        phone: "+243 970 000 001",
        password: NEW_PASSWORD,
        pin: "482913",
      });
      assert.equal(res.status, 201, JSON.stringify(res.body));
      assert.equal(res.body.data.company.id, companyId);

      const again = await request(app).post("/api/v1/invitations/accept").send({
        token,
        name: "Someone",
        password: NEW_PASSWORD,
        pin: "111111",
      });
      assert.equal(again.status, 404);

      await signIn("cashier", NEW_PASSWORD);
      const mine = await as("cashier", "get", "/companies");
      assert.deepEqual(
        mine.body.data.map((c) => [c.id, c.role]),
        [[companyId, "CASHIER"]],
      );

      const prisma = getPrisma();
      const user = await prisma.user.findUnique({
        where: { email: emails.cashier },
      });
      ids.cashier = user.id;
      assert.equal(user.status, "ACTIVE");
      assert.ok(user.emailVerifiedAt);

      const members = await as("owner", "get", team("/members"));
      const cashier = members.body.data.find((m) => m.userId === user.id);
      assert.equal(cashier.role, "CASHIER");
      assert.equal(cashier.phone, "+243970000001");
      assert.equal(cashier.hasPin, true);
      assert.equal(cashier.allEstablishments, false);
      assert.deepEqual(cashier.establishments, [
        { id: barId, name: "Bar Panorama" },
      ]);
      ids.cashierMember = cashier.id;

      const joined = await prisma.securityEvent.findFirst({
        where: { userId: user.id, event: "company_member_joined" },
      });
      assert.equal(joined.metadata.role, "CASHIER");
    });

    it("lets members see and change their own membership", async () => {
      const web = await request(app)
        .post("/api/v1/auth/login")
        .send({
          email: emails.cashier,
          password: NEW_PASSWORD,
          device: {
            id: randomUUID(),
            name: "Chrome on Windows",
            platform: "web",
          },
        });
      assert.equal(web.status, 200);
      tokens.cashier = web.body.data.tokens.accessToken;

      const mine = await as("cashier", "get", team("/me"));
      assert.equal(mine.status, 200);
      assert.equal(mine.body.data.role, "CASHIER");
      assert.equal(mine.body.data.hasPin, true);
      assert.equal(mine.body.data.pinHash, undefined);
      assert.ok(mine.body.data.pinUpdatedAt);

      const phone = await as("cashier", "patch", team("/me")).send({
        phone: "",
      });
      assert.equal(phone.status, 200);
      assert.equal(phone.body.data.phone, null);

      const pin = await as("cashier", "put", team("/me/pin")).send({
        pin: "5555",
      });
      assert.equal(pin.status, 200);
      const badPin = await as("cashier", "put", team("/me/pin")).send({
        pin: "55",
      });
      assert.equal(badPin.status, 422);

      const activity = await as("cashier", "get", team("/me/activity"));
      assert.equal(activity.status, 200);
      const actions = activity.body.data.map((a) => a.action);
      assert.ok(actions.includes("member.joined"));
      assert.ok(actions.includes("member.pin_changed"));
      assert.ok(actions.includes("member.updated"));
      assert.ok(!actions.includes("member.invited"));

      const team403 = await as("cashier", "get", team("/members"));
      assert.equal(team403.status, 403);
    });

    it("asks someone with an account to sign in and join", async () => {
      const invite = await as("owner", "post", team("/invitations")).send({
        email: emails.manager,
        role: "MANAGER",
        allEstablishments: true,
      });
      assert.equal(invite.status, 201);
      const token = inviteToken(emails.manager);

      const lookup = await request(app)
        .post("/api/v1/invitations/lookup")
        .send({ token });
      assert.equal(lookup.body.data.account, "EXISTING");

      const signUp = await request(app)
        .post("/api/v1/invitations/accept")
        .send({
          token,
          name: "Takeover",
          password: NEW_PASSWORD,
          pin: "123456",
        });
      assert.equal(signUp.status, 409);
      assert.equal(signUp.body.error.code, "ACCOUNT_EXISTS");

      const wrong = await as("stranger", "post", "/invitations/join").send({
        token,
        pin: "123456",
      });
      assert.equal(wrong.status, 403);
      assert.equal(wrong.body.error.code, "INVITATION_EMAIL_MISMATCH");

      const join = await as("manager", "post", "/invitations/join").send({
        token,
      });
      assert.equal(join.status, 201, JSON.stringify(join.body));
      assert.equal(join.body.data.role, "MANAGER");

      const mine = await as("manager", "get", team("/me"));
      assert.equal(mine.body.data.hasPin, false);
      assert.equal(mine.body.data.pinUpdatedAt, null);
    });

    it("lets managers manage only roles below their own", async () => {
      const owner = await as("manager", "post", team("/invitations")).send({
        email: emails.waiter,
        role: "OWNER",
        allEstablishments: true,
      });
      assert.equal(owner.status, 403);
      assert.equal(owner.body.error.code, "ROLE_NOT_ALLOWED");

      const peer = await as("manager", "post", team("/invitations")).send({
        email: emails.waiter,
        role: "MANAGER",
        allEstablishments: true,
      });
      assert.equal(peer.status, 403);

      const waiter = await as("manager", "post", team("/invitations")).send({
        email: emails.waiter,
        role: "ATTENDANT",
        establishmentIds: [mainId],
      });
      assert.equal(waiter.status, 201);

      const members = (await as("manager", "get", team("/members"))).body.data;
      const ownerMember = members.find((m) => m.role === "OWNER");
      const removeOwner = await as(
        "manager",
        "delete",
        team(`/members/${ownerMember.id}`),
      );
      assert.equal(removeOwner.status, 403);
    });

    it("refuses to invite someone who is already a member", async () => {
      const res = await as("owner", "post", team("/invitations")).send({
        email: emails.manager,
        role: "CASHIER",
        allEstablishments: true,
      });
      assert.equal(res.status, 409);
      assert.equal(res.body.error.code, "MEMBER_EXISTS");
    });

    it("cancels an invitation", async () => {
      const list = (await as("owner", "get", team("/invitations"))).body.data;
      const waiter = list.find((i) => i.email === emails.waiter);
      const res = await as(
        "owner",
        "delete",
        team(`/invitations/${waiter.id}`),
      );
      assert.equal(res.status, 204);

      const lookup = await request(app)
        .post("/api/v1/invitations/lookup")
        .send({ token: inviteToken(emails.waiter) });
      assert.equal(lookup.status, 404);
      const after = (await as("owner", "get", team("/invitations"))).body.data;
      assert.ok(!after.some((i) => i.email === emails.waiter));
    });

    it("lets the invited person decline", async () => {
      const invite = await as("owner", "post", team("/invitations")).send({
        email: emails.waiter,
        role: "ATTENDANT",
        allEstablishments: true,
      });
      assert.equal(invite.status, 201, JSON.stringify(invite.body));
      const token = inviteToken(emails.waiter);

      const res = await request(app)
        .post("/api/v1/invitations/decline")
        .send({ token });
      assert.equal(res.status, 204);

      const again = await request(app)
        .post("/api/v1/invitations/decline")
        .send({ token });
      assert.equal(again.status, 404);
      assert.equal(again.body.error.code, "INVITATION_INVALID");

      const accept = await request(app)
        .post("/api/v1/invitations/accept")
        .send({ token, name: "Late", password: NEW_PASSWORD, pin: "1234" });
      assert.equal(accept.status, 404);

      const after = (await as("owner", "get", team("/invitations"))).body.data;
      assert.ok(!after.some((i) => i.email === emails.waiter));
    });

    it("changes a member's role and locations", async () => {
      const res = await as(
        "owner",
        "patch",
        team(`/members/${ids.cashierMember}`),
      ).send({ role: "SUPERVISOR", establishmentIds: [mainId, barId] });
      assert.equal(res.status, 200, JSON.stringify(res.body));
      assert.equal(res.body.data.role, "SUPERVISOR");
      assert.equal(res.body.data.establishments.length, 2);

      const all = await as(
        "owner",
        "patch",
        team(`/members/${ids.cashierMember}`),
      ).send({ allEstablishments: true });
      assert.equal(all.body.data.allEstablishments, true);
      assert.deepEqual(all.body.data.establishments, []);

      const change = await getPrisma().securityEvent.findFirst({
        where: { userId: ids.cashier, event: "authz_change" },
        orderBy: { seq: "desc" },
      });
      assert.deepEqual(change.metadata, { from: "CASHIER", to: "SUPERVISOR" });
      assert.equal(change.actorUserId, ids.owner);
    });

    it("doesn't let an owner remove themselves here", async () => {
      const members = (await as("owner", "get", team("/members"))).body.data;
      const self = members.find((m) => m.userId === ids.owner);
      const res = await as("owner", "delete", team(`/members/${self.id}`));
      assert.equal(res.status, 400);
      assert.equal(res.body.error.code, "CANNOT_TARGET_SELF");
    });

    it("deletes the account of someone removed from their only business", async () => {
      const res = await as(
        "owner",
        "delete",
        team(`/members/${ids.cashierMember}`),
      );
      assert.equal(res.status, 204);

      const prisma = getPrisma();
      assert.equal(
        await prisma.user.findUnique({ where: { id: ids.cashier } }),
        null,
      );
      const email = lastEmail("account-deleted", emails.cashier);
      assert.equal(email.variables.by, "company");
      assert.equal(email.variables.company, "Hôtel Kivu");

      const audit = await prisma.auditLog.findFirst({
        where: { companyId, action: "member.removed" },
        orderBy: { occurredAt: "desc" },
      });
      assert.equal(audit.changes.name.from, "Amani Cashier");
    });

    it("keeps the account of someone who works for another business", async () => {
      const own = await as("manager", "post", "/companies").send({
        name: `Boutique ${run}`,
        businessType: "SHOP",
        country: "CD",
        city: "Bukavu",
        currency: "CDF",
        timezone: "Africa/Lubumbashi",
        planKey: TEST_PLAN,
      });
      assert.equal(own.status, 201);

      const members = (await as("owner", "get", team("/members"))).body.data;
      const manager = members.find((m) => m.userId === ids.manager);
      const res = await as("owner", "delete", team(`/members/${manager.id}`));
      assert.equal(res.status, 204);

      const prisma = getPrisma();
      assert.ok(await prisma.user.findUnique({ where: { id: ids.manager } }));
      const mine = await as("manager", "get", "/companies");
      assert.deepEqual(
        mine.body.data.map((c) => c.id),
        [own.body.data.id],
      );
      const removed = await prisma.securityEvent.findFirst({
        where: { userId: ids.manager, event: "company_member_removed" },
      });
      assert.equal(removed.metadata.accountDeleted, false);
    });

    it("records the team changes in the activity log", async () => {
      const res = await as("owner", "get", team("/audit-logs?limit=100"));
      const actions = new Set(res.body.data.map((a) => a.action));
      for (const action of [
        "member.invited",
        "member.invitation_cancelled",
        "member.joined",
        "member.updated",
        "member.removed",
      ]) {
        assert.ok(actions.has(action), action);
      }
    });
  },
);
