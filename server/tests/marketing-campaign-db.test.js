require("./helpers/setup");
const hasDb = Boolean(process.env.TEST_DATABASE_URL);
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "";
process.env.AUTH_ACCESS_TOKEN_SECRET = Buffer.alloc(32, 7).toString("base64");
process.env.AUTH_OTP_PEPPER = Buffer.alloc(32, 9).toString("base64");
process.env.AUTH_MFA_ENCRYPTION_KEY = Buffer.alloc(32, 5).toString("base64");
process.env.GEOIP_DB_PATH = "";
process.env.PUBLIC_API_URL = "https://api.test.moyopos.com";
process.env.MARKETING_UNSUBSCRIBE_SECRET =
  "test-unsubscribe-secret-0123456789abcdef";
process.env.SES_SNS_TOPIC_ARN =
  "arn:aws:sns:eu-west-1:123456789012:moyo-ses-events";
process.env.MARKETING_SMTP_HOST = "email-smtp.eu-west-1.amazonaws.com";
process.env.MARKETING_FROM_EMAIL = "news@news.moyopos.com";
process.env.MARKETING_POSTAL_ADDRESS = "Moyo, 1 Example Street, Goma, DR Congo";

const { randomUUID } = require("node:crypto");
const { describe, it, before, after, mock } = require("node:test");
const assert = require("node:assert/strict");

const queues = require("../src/queues");
const enqueued = [];
const bulk = [];
mock.method(queues, "enqueue", (key, name, data, opts) => {
  enqueued.push({ key, name, data, opts });
  return Promise.resolve({ id: "1" });
});
mock.method(queues, "enqueueBulk", (key, jobs) => {
  bulk.push(...jobs);
  return Promise.resolve([]);
});
const sns = require("../src/lib/sns");
mock.method(sns, "verifyMessage", () => Promise.resolve(true));
const marketingMailer = require("../src/lib/marketingMailer");
const mailed = [];
mock.method(marketingMailer, "sendMarketingMail", (message) => {
  mailed.push(message);
  return Promise.resolve({
    messageId: "<x@y>",
    sesMessageId: `ses-${randomUUID()}`,
  });
});

const request = require("supertest");
const app = require("../app");
const { getPrisma, disconnectPrisma } = require("../src/lib/database");
const JOB_NAMES = require("../src/queues/jobNames");
const marketingJob = require("../src/jobs/marketing.job");
const campaigns = require("../src/modules/marketing/campaign.service");
const { hashEmail } = require("../src/modules/marketing/marketing.tokens");

const startJob = marketingJob.handlers[JOB_NAMES.MARKETING.START_CAMPAIGN];
const sendJob = marketingJob.handlers[JOB_NAMES.MARKETING.SEND];
const fakeJob = (name, data) => ({
  id: "test",
  name,
  data,
  attemptsMade: 0,
  opts: { attempts: 6 },
  updateProgress: () => Promise.resolve(),
});

const tag = randomUUID();
const people = {
  reader: `mkt-reader-${tag}@test.moyopos.com`,
  optedOut: `mkt-optout-${tag}@test.moyopos.com`,
  bounced: `mkt-bounced-${tag}@test.moyopos.com`,
  pending: `mkt-pending-${tag}@test.moyopos.com`,
};
const ids = {};
const campaignIds = [];

async function newCampaign(name) {
  const campaign = await getPrisma().marketingCampaign.create({
    data: { name, subject: `${name} subject`, bodyMarkdown: "Hi **there**" },
  });
  campaignIds.push(campaign.id);
  return campaign.id;
}

async function runCampaign(campaignId) {
  await startJob(fakeJob(JOB_NAMES.MARKETING.START_CAMPAIGN, { campaignId }));
  for (const job of bulk.splice(0)) await sendJob(fakeJob(job.name, job.data));
}

const ourDeliveries = (campaignId) =>
  getPrisma().marketingDelivery.findMany({
    where: { campaignId, userId: { in: Object.values(ids) } },
  });

async function sentDelivery(name) {
  const campaignId = await newCampaign(name);
  await campaigns.startCampaign(campaignId);
  await runCampaign(campaignId);
  const [delivery] = (await ourDeliveries(campaignId)).filter(
    (d) => d.userId === ids.reader,
  );
  assert.equal(delivery.status, "SENT");
  return delivery;
}

const sesEvent = (event) =>
  request(app)
    .post("/api/v1/webhooks/ses")
    .set("Content-Type", "text/plain; charset=UTF-8")
    .send(
      JSON.stringify({
        Type: "Notification",
        MessageId: randomUUID(),
        TopicArn: process.env.SES_SNS_TOPIC_ARN,
        Message: JSON.stringify(event),
        Timestamp: new Date().toISOString(),
        SignatureVersion: "2",
        Signature: "mocked",
        SigningCertURL:
          "https://sns.eu-west-1.amazonaws.com/SimpleNotificationService-0.pem",
      }),
    );

describe(
  "marketing campaigns against a real database",
  { skip: !hasDb },
  () => {
    before(async () => {
      const prisma = getPrisma();
      const make = async (key, status, consent) => {
        const user = await prisma.user.create({
          data: {
            name: key,
            email: people[key],
            status,
            emailVerifiedAt: status === "ACTIVE" ? new Date() : null,
            marketingConsent: {
              create: { status: consent, source: "SETTINGS" },
            },
          },
        });
        ids[key] = user.id;
      };
      await make("reader", "ACTIVE", "SUBSCRIBED");
      await make("optedOut", "ACTIVE", "UNSUBSCRIBED");
      await make("bounced", "ACTIVE", "SUBSCRIBED");
      await make("pending", "PENDING_EMAIL", "SUBSCRIBED");
      await prisma.emailSuppression.create({
        data: { emailHash: hashEmail(people.bounced), reason: "HARD_BOUNCE" },
      });
    });

    after(async () => {
      const prisma = getPrisma();
      await prisma.marketingCampaign.deleteMany({
        where: { id: { in: campaignIds } },
      });
      await prisma.marketingConsentEvent.deleteMany({
        where: { userId: { in: Object.values(ids) } },
      });
      await prisma.emailSuppression.deleteMany({
        where: { emailHash: { in: Object.values(people).map(hashEmail) } },
      });
      await prisma.user.deleteMany({
        where: { email: { in: Object.values(people) } },
      });
      await disconnectPrisma();
    });

    it("sends only to active, subscribed, deliverable users", async () => {
      const campaignId = await newCampaign("Launch");
      await campaigns.startCampaign(campaignId);
      assert.equal(enqueued.at(-1).name, JOB_NAMES.MARKETING.START_CAMPAIGN);
      assert.equal(enqueued.at(-1).opts.jobId, `campaign-start-${campaignId}`);

      await runCampaign(campaignId);

      const deliveries = await ourDeliveries(campaignId);
      const byUser = Object.fromEntries(deliveries.map((d) => [d.userId, d]));
      assert.deepEqual(
        new Set(Object.keys(byUser)),
        new Set([ids.reader, ids.bounced]),
      );
      assert.equal(byUser[ids.reader].status, "SENT");
      assert.ok(byUser[ids.reader].sesMessageId);
      assert.equal(byUser[ids.bounced].status, "SKIPPED");
      assert.equal(byUser[ids.bounced].error, "suppressed");
      assert.equal(mailed.filter((m) => m.to === people.reader).length, 1);
      assert.ok(
        mailed
          .find((m) => m.to === people.reader)
          .unsubscribeUrl.includes(ids.reader),
      );

      const campaign = await getPrisma().marketingCampaign.findUnique({
        where: { id: campaignId },
      });
      assert.equal(campaign.status, "SENT");
    });

    it("never sends the same delivery twice", async () => {
      const delivery = await sentDelivery("Repeat");
      const before = mailed.length;
      await sendJob(
        fakeJob(JOB_NAMES.MARKETING.SEND, { deliveryId: delivery.id }),
      );
      assert.equal(mailed.length, before);

      // An interrupted send is marked failed, not sent again.
      const campaignId = await newCampaign("Interrupted");
      await campaigns.startCampaign(campaignId);
      await startJob(
        fakeJob(JOB_NAMES.MARKETING.START_CAMPAIGN, { campaignId }),
      );
      const [stuck] = (await ourDeliveries(campaignId)).filter(
        (d) => d.userId === ids.reader,
      );
      await getPrisma().marketingDelivery.update({
        where: { id: stuck.id },
        data: { status: "SENDING" },
      });
      await sendJob(
        fakeJob(JOB_NAMES.MARKETING.SEND, { deliveryId: stuck.id }),
      );
      const after = await getPrisma().marketingDelivery.findUnique({
        where: { id: stuck.id },
      });
      assert.equal(after.status, "FAILED");
      assert.equal(mailed.length, before);
      await campaigns.cancelCampaign(campaignId);
      bulk.length = 0;
    });

    it("starts scheduled campaigns when due, and skips the rest after a cancel", async () => {
      const campaignId = await newCampaign("Scheduled");
      await getPrisma().marketingCampaign.update({
        where: { id: campaignId },
        data: { status: "SCHEDULED", scheduledAt: new Date(Date.now() - 1000) },
      });
      const result = await campaigns.startDueCampaigns(new Date());
      assert.ok(result.started >= 1);

      await startJob(
        fakeJob(JOB_NAMES.MARKETING.START_CAMPAIGN, { campaignId }),
      );
      const { skipped } = await campaigns.cancelCampaign(campaignId);
      assert.ok(skipped >= 1);

      const before = mailed.length;
      for (const job of bulk.splice(0))
        await sendJob(fakeJob(job.name, job.data));
      assert.equal(mailed.length, before);
      const [delivery] = (await ourDeliveries(campaignId)).filter(
        (d) => d.userId === ids.reader,
      );
      assert.equal(delivery.status, "SKIPPED");
      await assert.rejects(campaigns.cancelCampaign(campaignId), {
        statusCode: 409,
      });
    });

    it("follows the delivery through SES events", async () => {
      const delivery = await sentDelivery("Tracked");
      const mail = { messageId: delivery.sesMessageId };

      let res = await sesEvent({ eventType: "Delivery", mail, delivery: {} });
      assert.equal(res.status, 200);
      let row = await getPrisma().marketingDelivery.findUnique({
        where: { id: delivery.id },
      });
      assert.equal(row.status, "DELIVERED");

      res = await sesEvent({
        eventType: "Complaint",
        mail,
        complaint: {
          complaintFeedbackType: "not-spam",
          complainedRecipients: [{ emailAddress: people.reader }],
        },
      });
      assert.equal(res.status, 200);
      row = await getPrisma().marketingDelivery.findUnique({
        where: { id: delivery.id },
      });
      assert.equal(row.status, "DELIVERED");

      res = await sesEvent({
        eventType: "Complaint",
        mail,
        complaint: {
          complaintFeedbackType: "abuse",
          complainedRecipients: [{ emailAddress: people.reader }],
        },
      });
      assert.equal(res.status, 200);
      row = await getPrisma().marketingDelivery.findUnique({
        where: { id: delivery.id },
      });
      assert.equal(row.status, "COMPLAINED");

      const stats = await campaigns.campaignStats(delivery.campaignId);
      assert.ok(stats.COMPLAINED >= 1);
    });
  },
);
