require("./helpers/setup");
const hasRedis = Boolean(process.env.TEST_REDIS_URL);
process.env.REDIS_URL = process.env.TEST_REDIS_URL ?? "";
process.env.QUEUE_PREFIX = `marketflow:test:${process.pid}-${Date.now()}`;
process.env.SMTP_HOST = "smtp.test.local";
process.env.SMTP_FROM_EMAIL = "no-reply@marketflow.test";
process.env.SMTP_USER = "";
process.env.SMTP_PASSWORD = "";

const { describe, it, before, after, mock } = require("node:test");
const assert = require("node:assert/strict");
const nodemailer = require("nodemailer");

// The workers run in this process, so stub SMTP before the mailer creates a transport.
mock.method(nodemailer, "createTransport", () => ({
  sendMail: (message) =>
    Promise.resolve({
      accepted: [message.to],
      rejected: [],
      messageId: "<test@marketflow>",
    }),
  verify: () => Promise.resolve(true),
  close: () => {},
}));

const { QueueEvents } = require("bullmq");
const { createClient, closeRedis } = require("../src/lib/redis");
const { QUEUES } = require("../src/queues/definitions");
const { enqueue, getQueue, closeQueues } = require("../src/queues");
const { startWorkers, stopWorkers } = require("../src/workers");
const JOB_NAMES = require("../src/queues/jobNames");

after(() => closeRedis());

describe("queues integration", { skip: !hasRedis }, () => {
  const validEmail = {
    template: "auth-code",
    purpose: "REGISTER",
    to: "cashier@shop.com",
    variables: { name: "Cashier", code: "123456", expiresInMinutes: 5 },
  };
  let handle;
  let events;
  let eventsConnection;

  before(async () => {
    handle = startWorkers();
    eventsConnection = createClient("test-events", {
      maxRetriesPerRequest: null,
    });
    events = new QueueEvents(QUEUES.email.name, {
      connection: eventsConnection,
      prefix: process.env.QUEUE_PREFIX,
    });
    await events.waitUntilReady();
  });

  after(async () => {
    await events.close();
    eventsConnection.disconnect();
    await stopWorkers(handle);
    for (const key of Object.keys(QUEUES)) {
      await getQueue(key).obliterate({ force: true });
    }
    await closeQueues();
  });

  it("processes an email job end to end", async () => {
    const job = await enqueue("email", JOB_NAMES.EMAIL.SEND, validEmail);
    const result = await job.waitUntilFinished(events, 10_000);
    assert.deepEqual(result, { delivered: true });
  });

  it("fails an invalid payload immediately, without retries", async () => {
    const job = await enqueue("email", JOB_NAMES.EMAIL.SEND, {
      template: "nope",
    });
    await assert.rejects(job.waitUntilFinished(events, 10_000));
    assert.equal(await job.getState(), "failed");
  });

  it("ignores a duplicate job id", async () => {
    const jobId = `dup-${Date.now()}`;
    const a = await enqueue("email", JOB_NAMES.EMAIL.SEND, validEmail, {
      jobId,
    });
    const b = await enqueue("email", JOB_NAMES.EMAIL.SEND, validEmail, {
      jobId,
    });
    assert.equal(a.id, b.id);
  });
});
