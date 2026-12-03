require("./helpers/setup");
const hasDb = Boolean(process.env.TEST_DATABASE_URL);
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "";
process.env.AUTH_ACCESS_TOKEN_SECRET = Buffer.alloc(32, 7).toString("base64");
process.env.AUTH_OTP_PEPPER = Buffer.alloc(32, 9).toString("base64");
process.env.AUTH_MFA_ENCRYPTION_KEY = Buffer.alloc(32, 5).toString("base64");
process.env.AUTH_RATE_LIMIT_MAX = "1000";
process.env.GEOIP_DB_PATH = "";
process.env.MARKETING_UNSUBSCRIBE_SECRET =
  "test-unsubscribe-secret-0123456789abcdef";
process.env.SES_SNS_TOPIC_ARN =
  "arn:aws:sns:eu-west-1:123456789012:marketflow-ses-events";

const { randomUUID } = require("node:crypto");
const { describe, it, before, after, mock } = require("node:test");
const assert = require("node:assert/strict");

const queues = require("../src/queues");
mock.method(queues, "enqueue", () => Promise.resolve({ id: "1" }));
const sns = require("../src/lib/sns");
mock.method(sns, "verifyMessage", () => Promise.resolve(true));

const request = require("supertest");
const app = require("../app");
const { getPrisma, disconnectPrisma } = require("../src/lib/database");
const { hashPassword } = require("../src/modules/auth/utils/password");
const {
  hashEmail,
  unsubscribeToken,
} = require("../src/modules/marketing/marketing.tokens");

const PASSWORD = "Integration-Pass-01";
const TOPIC = process.env.SES_SNS_TOPIC_ARN;
const optIn = `mkt-in-${randomUUID()}@test.marketflows.com`;
const optOut = `mkt-out-${randomUUID()}@test.marketflows.com`;
const member = `mkt-member-${randomUUID()}@test.marketflows.com`;
const bounced = `mkt-bounce-${randomUUID()}@test.marketflows.com`;
const emails = [optIn, optOut, member, bounced];
let memberId;
let token;

const sesEvent = (event) =>
  request(app)
    .post("/api/v1/webhooks/ses")
    .set("Content-Type", "text/plain; charset=UTF-8")
    .send(
      JSON.stringify({
        Type: "Notification",
        MessageId: randomUUID(),
        TopicArn: TOPIC,
        Message: JSON.stringify(event),
        Timestamp: new Date().toISOString(),
        SignatureVersion: "2",
        Signature: "mocked",
        SigningCertURL:
          "https://sns.eu-west-1.amazonaws.com/SimpleNotificationService-0.pem",
      }),
    );

const api = (method) =>
  request(app)
    [method]("/api/v1/notifications/marketing")
    .set("Authorization", `Bearer ${token}`);

const consentEvents = (userId) =>
  getPrisma().marketingConsentEvent.findMany({
    where: { userId },
    orderBy: { occurredAt: "asc" },
  });

const userWithConsent = (email) =>
  getPrisma().user.findUnique({
    where: { email },
    include: { marketingConsent: true },
  });

describe("marketing consent against a real database", { skip: !hasDb }, () => {
  before(async () => {
    const user = await getPrisma().user.create({
      data: {
        name: "Member",
        email: member,
        status: "ACTIVE",
        emailVerifiedAt: new Date(),
        passwordHash: await hashPassword(PASSWORD),
      },
    });
    memberId = user.id;
    const res = await request(app)
      .post("/api/v1/auth/login")
      .send({
        email: member,
        password: PASSWORD,
        device: { id: randomUUID(), name: "CI laptop", platform: "linux" },
      });
    assert.equal(res.status, 200);
    token = res.body.data.tokens.accessToken;
  });

  after(async () => {
    const prisma = getPrisma();
    const users = await prisma.user.findMany({
      where: { email: { in: emails } },
      select: { id: true },
    });
    await prisma.marketingConsentEvent.deleteMany({
      where: { userId: { in: users.map((u) => u.id) } },
    });
    await prisma.emailSuppression.deleteMany({
      where: { emailHash: { in: emails.map(hashEmail) } },
    });
    await prisma.user.deleteMany({ where: { email: { in: emails } } });
    await disconnectPrisma();
  });

  it("records consent given at sign-up", async () => {
    const res = await request(app).post("/api/v1/auth/register").send({
      name: "Opt In",
      email: optIn,
      password: PASSWORD,
      marketingOptIn: true,
    });
    assert.equal(res.status, 202);
    const user = await userWithConsent(optIn);
    assert.equal(user.marketingConsent.status, "SUBSCRIBED");
    assert.equal(user.marketingConsent.source, "SIGNUP");
    const [event] = await consentEvents(user.id);
    assert.equal(event.status, "SUBSCRIBED");
    assert.equal(event.emailHash, hashEmail(optIn));
    assert.match(event.wording, /product news/);
  });

  it("stores nothing when the box is left unticked", async () => {
    const res = await request(app)
      .post("/api/v1/auth/register")
      .send({ name: "Opt Out", email: optOut, password: PASSWORD });
    assert.equal(res.status, 202);
    const user = await userWithConsent(optOut);
    assert.equal(user.marketingConsent, null);
    assert.equal((await consentEvents(user.id)).length, 0);
  });

  it("turns marketing email on and off from settings", async () => {
    let res = await api("get");
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.data, {
      subscribed: false,
      updatedAt: null,
      deliverable: true,
    });

    res = await api("put").send({ subscribed: true });
    assert.equal(res.body.data.subscribed, true);
    await api("put").send({ subscribed: true }); // unchanged: no new event
    res = await api("put").send({ subscribed: false });
    assert.equal(res.body.data.subscribed, false);

    const events = await consentEvents(memberId);
    assert.deepEqual(
      events.map((e) => [e.status, e.source]),
      [
        ["SUBSCRIBED", "SETTINGS"],
        ["UNSUBSCRIBED", "SETTINGS"],
      ],
    );
  });

  it("unsubscribes once from the email link, never on GET", async () => {
    await api("put").send({ subscribed: true });
    const link = `/api/v1/email/unsubscribe/${unsubscribeToken(memberId)}`;

    assert.equal((await request(app).get(link)).status, 200);
    assert.equal((await api("get")).body.data.subscribed, true);

    const res = await request(app)
      .post(link)
      .type("form")
      .send("List-Unsubscribe=One-Click");
    assert.equal(res.status, 200);
    await request(app)
      .post(link)
      .type("form")
      .send("List-Unsubscribe=One-Click");
    assert.equal((await api("get")).body.data.subscribed, false);

    const events = await consentEvents(memberId);
    assert.deepEqual(
      events.slice(-2).map((e) => [e.status, e.source]),
      [
        ["SUBSCRIBED", "SETTINGS"],
        ["UNSUBSCRIBED", "UNSUBSCRIBE_LINK"],
      ],
    );
  });

  it("suppresses an address after a hard bounce only", async () => {
    const prisma = getPrisma();
    let res = await sesEvent({
      eventType: "Bounce",
      bounce: {
        bounceType: "Transient",
        bounceSubType: "MailboxFull",
        bouncedRecipients: [{ emailAddress: bounced }],
      },
    });
    assert.equal(res.status, 200);
    assert.equal(
      await prisma.emailSuppression.count({
        where: { emailHash: hashEmail(bounced) },
      }),
      0,
    );

    res = await sesEvent({
      eventType: "Bounce",
      bounce: {
        bounceType: "Permanent",
        bounceSubType: "NoEmail",
        bouncedRecipients: [{ emailAddress: bounced.toUpperCase() }],
      },
    });
    assert.equal(res.status, 200);
    const row = await prisma.emailSuppression.findUnique({
      where: { emailHash: hashEmail(bounced) },
    });
    assert.equal(row.reason, "HARD_BOUNCE");
    assert.equal(row.detail, "NoEmail");
  });

  it("unsubscribes and suppresses after a complaint", async () => {
    await api("put").send({ subscribed: true });
    const res = await sesEvent({
      eventType: "Complaint",
      complaint: {
        complaintFeedbackType: "abuse",
        complainedRecipients: [{ emailAddress: member }],
      },
    });
    assert.equal(res.status, 200);

    const consent = (await api("get")).body.data;
    assert.equal(consent.subscribed, false);
    assert.equal(consent.deliverable, false);
    const [last] = (await consentEvents(memberId)).slice(-1);
    assert.deepEqual([last.status, last.source], ["UNSUBSCRIBED", "COMPLAINT"]);
  });
});
