require("./helpers/setup");
const hasRedis = Boolean(process.env.TEST_REDIS_URL);
process.env.REDIS_URL = process.env.TEST_REDIS_URL ?? "";
process.env.QUEUE_PREFIX = `sokoflow:test:${process.pid}-${Date.now()}`;

const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { QueueEvents } = require("bullmq");
const { createClient, closeRedis } = require("../src/lib/redis");
const { QUEUES } = require("../src/queues/definitions");
const { enqueue, getQueue, closeQueues } = require("../src/queues");
const { startWorkers, stopWorkers } = require("../src/workers");
const JOB_NAMES = require("../src/queues/jobNames");

after(() => closeRedis());

describe("queues integration", { skip: !hasRedis }, () => {
  const validEmail = { template: "verify-email", to: "cashier@shop.com" };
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
    const a = await enqueue("email", JOB_NAMES.EMAIL.SEND, validEmail, {
      jobId: "dup-1",
    });
    const b = await enqueue("email", JOB_NAMES.EMAIL.SEND, validEmail, {
      jobId: "dup-1",
    });
    assert.equal(a.id, b.id);
  });
});
