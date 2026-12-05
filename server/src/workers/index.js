const { Worker, UnrecoverableError } = require("bullmq");
const Sentry = require("@sentry/node");
const env = require("../config/env");
const logger = require("../lib/logger").child({ module: "workers" });
const { createClient } = require("../lib/redis");
const { QUEUES } = require("../queues/definitions");
const { createProcessor } = require("../queues/processor");

const handlersByQueue = {
  email: require("../jobs/email.job").handlers,
  reports: require("../jobs/reports.job").handlers,
  maintenance: require("../jobs/maintenance.job").handlers,
  marketing: require("../jobs/marketing.job").handlers,
  notifications: require("../jobs/announcement.job").handlers,
  payments: require("../jobs/payments.job").handlers,
};

function startWorkers() {
  if (!env.REDIS_URL) throw new Error("REDIS_URL is required to run workers");

  const connection = createClient("worker", { maxRetriesPerRequest: null });

  const workers = Object.entries(QUEUES).map(([key, def]) => {
    const worker = new Worker(def.name, createProcessor(handlersByQueue[key]), {
      connection,
      prefix: env.QUEUE_PREFIX,
      concurrency: def.concurrency,
      ...(def.limiter && { limiter: def.limiter }),
    });

    worker.on("completed", (job) => {
      logger.info(
        { queue: def.name, jobName: job.name, jobId: job.id },
        "Job completed",
      );
    });

    worker.on("failed", (job, err) => {
      const attempts = job?.opts?.attempts ?? 1;
      const exhausted =
        err instanceof UnrecoverableError ||
        (job?.attemptsMade ?? 0) >= attempts;
      const fields = {
        queue: def.name,
        jobName: job?.name,
        jobId: job?.id,
        attemptsMade: job?.attemptsMade,
        err,
      };

      if (!exhausted) {
        logger.warn(fields, "Job failed, will retry");
        return;
      }

      logger.error(fields, "Job failed permanently");
      Sentry.withScope((scope) => {
        scope.setTag("queue", def.name);
        scope.setTag("job_name", job?.name ?? "unknown");
        if (job?.id) scope.setTag("job_id", String(job.id));
        Sentry.captureException(err);
      });
    });

    worker.on("error", (err) => {
      logger.error({ err, queue: def.name }, "Worker error");
    });

    return worker;
  });

  return { workers, connection };
}

async function stopWorkers({ workers, connection }) {
  await Promise.all(workers.map((worker) => worker.close()));
  await connection.quit().catch(() => connection.disconnect());
}

module.exports = { startWorkers, stopWorkers };
