require("./helpers/setup");
const hasDb = Boolean(process.env.TEST_DATABASE_URL);
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "";
process.env.AUTH_ACCESS_TOKEN_SECRET = Buffer.alloc(32, 7).toString("base64");
process.env.AUTH_OTP_PEPPER = Buffer.alloc(32, 9).toString("base64");
process.env.AUTH_MFA_ENCRYPTION_KEY = Buffer.alloc(32, 5).toString("base64");
process.env.AUTH_RATE_LIMIT_MAX = "1000";
process.env.GEOIP_DB_PATH = "";
process.env.PUBLIC_API_URL = "https://api.test.moyopos.com";
process.env.MARKETING_UNSUBSCRIBE_SECRET =
  "test-unsubscribe-secret-0123456789abcdef";
process.env.MARKETING_SMTP_HOST = "email-smtp.eu-west-1.amazonaws.com";
process.env.MARKETING_SMTP_USER = "";
process.env.MARKETING_SMTP_PASSWORD = "";
process.env.MARKETING_FROM_EMAIL = "news@news.moyopos.com";
process.env.MARKETING_POSTAL_ADDRESS = "Moyo, 1 Example Street, Goma, DR Congo";

const { randomUUID } = require("node:crypto");
const { describe, it, before, after, mock } = require("node:test");
const assert = require("node:assert/strict");

const queues = require("../src/queues");
const enqueued = [];
mock.method(queues, "enqueue", (key, name, data, opts) => {
  enqueued.push({ key, name, data, opts });
  return Promise.resolve({ id: "1" });
});
const marketingMailer = require("../src/lib/marketingMailer");
const mailed = [];
mock.method(marketingMailer, "sendMarketingMail", (message) => {
  mailed.push(message);
  return Promise.resolve({ messageId: "<x@y>", sesMessageId: "ses-test" });
});

const request = require("supertest");
const app = require("../app");
const { getPrisma, disconnectPrisma } = require("../src/lib/database");
const totp = require("../src/modules/auth/utils/totp");
const { hashPassword } = require("../src/modules/auth/utils/password");
const { ROLES } = require("../src/modules/admin/admin.roles");
const JOB_NAMES = require("../src/queues/jobNames");
const announcementJob = require("../src/jobs/announcement.job");

const PASSWORD = "Integration-Pass-01";
const run = randomUUID().slice(0, 8);
const email = `messaging-${run}@test.moyopos.com`;
const state = {};

const device = () => ({ id: randomUUID(), name: "CI", platform: "linux" });
const as = (method, path) =>
  request(app)
    [method](`/api/v1${path}`)
    .set("Authorization", `Bearer ${state.accessToken}`);
const admin = (method, path) => as(method, `/admin${path}`);

const freshAppCode = async () => {
  await getPrisma().userMfaMethod.updateMany({
    where: { userId: state.userId },
    data: { lastUsedStep: null },
  });
  return totp.generateCode(state.secret);
};

async function login() {
  let res = await request(app)
    .post("/api/v1/auth/login")
    .send({ email, password: PASSWORD, device: device() });
  if (res.body.data?.mfaRequired) {
    res = await request(app)
      .post("/api/v1/auth/mfa/challenge/verify")
      .send({
        mfaToken: res.body.data.mfaToken,
        method: "AUTHENTICATOR_APP",
        code: await freshAppCode(),
        device: device(),
      });
  }
  assert.equal(res.status, 200, JSON.stringify(res.body));
  state.accessToken = res.body.data.tokens.accessToken;
}

async function withApproval(method, path, body = {}) {
  const first = await admin(method, path).send(body);
  assert.equal(first.status, 202, JSON.stringify(first.body));
  const { id } = first.body.data.approval;
  const approved = await as("post", `/auth/approvals/${id}/approve`).send({
    method: "AUTHENTICATOR_APP",
    code: await freshAppCode(),
  });
  assert.equal(approved.status, 200, JSON.stringify(approved.body));
  return await admin(method, path).send({ ...body, approvalId: id });
}

const draft = {
  name: `Launch ${run}`,
  subject: "Big news",
  bodyMarkdown: "# Hello\n\nSomething **new** is here.",
};

async function createDraft(overrides = {}) {
  const res = await admin("post", "/campaigns").send({
    ...draft,
    ...overrides,
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body.data;
}

const lastEvent = (event, targetId) =>
  getPrisma().securityEvent.findFirst({
    where: { event, targetId },
    orderBy: [{ occurredAt: "desc" }, { seq: "desc" }],
  });

describe("admin messaging against a real database", { skip: !hasDb }, () => {
  before(async () => {
    const prisma = getPrisma();
    const role = await prisma.role.findUnique({
      where: { key: ROLES.SYSTEM_ADMIN },
      select: { id: true },
    });
    const user = await prisma.user.create({
      data: {
        name: "Messaging admin",
        email,
        status: "ACTIVE",
        emailVerifiedAt: new Date(),
        passwordHash: await hashPassword(PASSWORD),
        roleId: role.id,
      },
      select: { id: true },
    });
    state.userId = user.id;

    await login();
    const setup = await as("post", "/auth/mfa/authenticator/setup");
    state.secret = setup.body.data.secret;
    const enabled = await as("post", "/auth/mfa/authenticator/enable").send({
      code: totp.generateCode(state.secret),
    });
    assert.equal(enabled.status, 200);
    await login();
  });

  after(async () => {
    const prisma = getPrisma();
    await prisma.marketingCampaign.deleteMany({
      where: { name: { endsWith: run } },
    });
    if (state.userId)
      await prisma.announcement.deleteMany({
        where: { createdById: state.userId },
      });
    await prisma.user.deleteMany({ where: { email } });
    await disconnectPrisma();
  });

  it("creates, lists, edits and deletes drafts", async () => {
    const campaign = await createDraft({ preheader: "Read this" });
    assert.equal(campaign.status, "DRAFT");
    assert.equal(campaign.preheader, "Read this");
    assert.equal(campaign.createdBy.id, state.userId);
    assert.equal(typeof campaign.audienceSize, "number");
    assert.equal(campaign.stats, null);

    const list = await admin("get", `/campaigns?search=${run}`);
    assert.equal(list.status, 200);
    assert.deepEqual(
      list.body.data.map((c) => c.id),
      [campaign.id],
    );
    assert.equal(list.body.data[0].bodyMarkdown, undefined);

    const edited = await admin("patch", `/campaigns/${campaign.id}`).send({
      subject: "Bigger news",
      preheader: null,
    });
    assert.equal(edited.status, 200);
    assert.equal(edited.body.data.subject, "Bigger news");
    assert.equal(edited.body.data.preheader, null);

    const empty = await admin("patch", `/campaigns/${campaign.id}`).send({});
    assert.equal(empty.status, 422);

    const removed = await admin("delete", `/campaigns/${campaign.id}`);
    assert.equal(removed.status, 204);
    const gone = await admin("get", `/campaigns/${campaign.id}`);
    assert.equal(gone.status, 404);
  });

  it("previews and sends a test to the admin", async () => {
    const campaign = await createDraft();

    const preview = await admin("get", `/campaigns/${campaign.id}/preview`);
    assert.equal(preview.status, 200);
    assert.equal(preview.body.data.subject, "Big news");
    assert.match(preview.body.data.html, /<strong>new<\/strong>/);
    assert.match(preview.body.data.text, /Unsubscribe: https:\/\/api\.test/);

    const test = await admin("post", `/campaigns/${campaign.id}/test`);
    assert.equal(test.status, 200);
    assert.equal(test.body.data.sentTo, email);
    const sent = mailed.at(-1);
    assert.equal(sent.to, email);
    assert.equal(sent.subject, "[Test] Big news");
    assert.match(sent.unsubscribeUrl, new RegExp(state.userId));
  });

  it("sends a campaign only after approval", async () => {
    const campaign = await createDraft();
    const res = await withApproval("post", `/campaigns/${campaign.id}/send`);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.data.status, "SENDING");
    assert.ok(res.body.data.stats);

    const job = enqueued.at(-1);
    assert.equal(job.name, JOB_NAMES.MARKETING.START_CAMPAIGN);
    assert.deepEqual(job.data, { campaignId: campaign.id });

    const event = await lastEvent("admin_campaign_sent", campaign.id);
    assert.equal(event.actorUserId, state.userId);
    assert.equal(event.metadata.scheduled, false);

    const edit = await admin("patch", `/campaigns/${campaign.id}`).send({
      subject: "Too late",
    });
    assert.equal(edit.status, 409);
    const remove = await admin("delete", `/campaigns/${campaign.id}`);
    assert.equal(remove.status, 409);

    const cancelled = await admin("post", `/campaigns/${campaign.id}/cancel`);
    assert.equal(cancelled.status, 200);
    assert.equal(cancelled.body.data.status, "CANCELLED");
    assert.ok(await lastEvent("admin_campaign_cancelled", campaign.id));
  });

  it("rejects an approval after the campaign was edited", async () => {
    const campaign = await createDraft();
    const path = `/campaigns/${campaign.id}/send`;
    const first = await admin("post", path).send({});
    assert.equal(first.status, 202);
    const { id } = first.body.data.approval;
    const approved = await as("post", `/auth/approvals/${id}/approve`).send({
      method: "AUTHENTICATOR_APP",
      code: await freshAppCode(),
    });
    assert.equal(approved.status, 200, JSON.stringify(approved.body));

    const edited = await admin("patch", `/campaigns/${campaign.id}`).send({
      name: `B ${run}`,
    });
    assert.equal(edited.status, 200, JSON.stringify(edited.body));
    const res = await admin("post", path).send({ approvalId: id });
    assert.equal(res.status, 403);
    assert.equal(res.body.error.code, "APPROVAL_REQUIRED");

    const current = await admin("get", `/campaigns/${campaign.id}`);
    assert.equal(current.body.data.status, "DRAFT");
  });

  it("schedules and unschedules a campaign", async () => {
    const campaign = await createDraft();
    const scheduledAt = new Date(Date.now() + 86_400_000).toISOString();
    const queuedBefore = enqueued.length;

    const res = await withApproval("post", `/campaigns/${campaign.id}/send`, {
      scheduledAt,
    });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.data.status, "SCHEDULED");
    assert.equal(res.body.data.scheduledAt, scheduledAt);
    assert.equal(enqueued.length, queuedBefore);

    const past = await admin("post", `/campaigns/${campaign.id}/send`).send({
      scheduledAt: "2020-01-01T00:00:00Z",
    });
    assert.equal(past.status, 400);

    const back = await admin("post", `/campaigns/${campaign.id}/unschedule`);
    assert.equal(back.status, 200);
    assert.equal(back.body.data.status, "DRAFT");
    assert.equal(back.body.data.scheduledAt, null);
    assert.ok(await lastEvent("admin_campaign_unscheduled", campaign.id));

    const again = await admin("post", `/campaigns/${campaign.id}/unschedule`);
    assert.equal(again.status, 409);
  });

  it("checks announcement input", async () => {
    const res = await admin("post", "/announcements").send({
      title: "Hi",
      body: "Hello",
      link: "https://evil.example.com",
    });
    assert.equal(res.status, 422);
  });

  it("sends an announcement to the admin", async () => {
    const res = await admin("post", "/announcements").send({
      title: "Maintenance tonight",
      body: "Moyo will be down for 10 minutes at 22:00.",
      link: "/app/settings/",
      audience: "SELF",
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    const announcement = res.body.data;
    assert.equal(announcement.status, "SENDING");

    const job = enqueued.at(-1);
    assert.equal(job.key, "notifications");
    assert.equal(job.opts.jobId, `announcement-${announcement.id}`);

    const handler = announcementJob.handlers[JOB_NAMES.NOTIFICATIONS.ANNOUNCE];
    const result = await handler({
      id: "test",
      name: job.name,
      data: job.data,
      updateProgress: () => Promise.resolve(),
    });
    assert.equal(result.recipients, 1);

    const notification = await getPrisma().notification.findFirst({
      where: { userId: state.userId, type: "system.announcement" },
      orderBy: { createdAt: "desc" },
    });
    assert.equal(notification.category, "SYSTEM");
    assert.equal(notification.title, "Maintenance tonight");
    assert.equal(notification.link, "/app/settings/");

    const list = await admin("get", "/announcements");
    const saved = list.body.data.find((a) => a.id === announcement.id);
    assert.equal(saved.status, "SENT");
    assert.equal(saved.recipients, 1);
    assert.ok(await lastEvent("admin_announcement_sent", announcement.id));
  });
});
