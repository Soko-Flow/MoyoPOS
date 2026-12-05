const { Queue } = require("bullmq");
const env = require("../config/env");
const { getRedis } = require("../lib/redis");
const logger = require("../lib/logger").child({ module: "queues" });
const { AppError } = require("../errors");
const { QUEUES } = require("./definitions");

const queues = new Map();

function getQueue(key) {
  const def = QUEUES[key];
  if (!def) throw new Error(`Unknown queue "${key}"`);

  const connection = getRedis();
  if (!connection) {
    throw new AppError("Background jobs are unavailable", {
      statusCode: 503,
      code: "QUEUE_UNAVAILABLE",
    });
  }

  if (!queues.has(key)) {
    const queue = new Queue(def.name, {
      connection,
      prefix: env.QUEUE_PREFIX,
      defaultJobOptions: def.jobOptions,
    });
    queue.on("error", (err) =>
      logger.error({ err, queue: def.name }, "Queue error"),
    );
    queues.set(key, queue);
  }
  return queues.get(key);
}

function enqueue(key, jobName, data, opts) {
  return getQueue(key).add(jobName, data, opts);
}

function enqueueBulk(key, jobs) {
  return getQueue(key).addBulk(jobs);
}

async function closeQueues() {
  await Promise.all([...queues.values()].map((queue) => queue.close()));
  queues.clear();
}

module.exports = { getQueue, enqueueBulk, enqueue, closeQueues };
