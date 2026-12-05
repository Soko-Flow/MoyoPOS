require("./instrument");

const Sentry = require("@sentry/node");
const logger = require("./src/lib/logger");
const { startWorkers, stopWorkers } = require("./src/workers");
const { closeMailer } = require("./src/lib/mailer");
const { registerSchedules } = require("./src/workers/schedules");
const { closeQueues } = require("./src/queues");
const { closeRedis } = require("./src/lib/redis");
const { QUEUES } = require("./src/queues/definitions");
const { disconnectPrisma } = require("./src/lib/database");
const { closeMarketingMailer } = require("./src/lib/marketingMailer");

async function main() {
  const handle = startWorkers();
  await registerSchedules();
  logger.info({ queues: Object.keys(QUEUES) }, "Workers started");

  const fatal = (message) => (err) => {
    logger.fatal({ err }, message);
    Sentry.flush(2000).finally(() => process.exit(1));
  };
  process.on("unhandledRejection", fatal("Unhandled promise rejection"));
  process.on("uncaughtException", fatal("Uncaught exception"));

  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.on(signal, async () => {
      logger.info({ signal }, "Shutting down workers");
      setTimeout(() => process.exit(1), 30_000).unref();
      await stopWorkers(handle);
      await closeQueues();
      await disconnectPrisma();
      await closeMailer();
      closeMarketingMailer();
      await closeRedis();
    });
  }
}

main().catch((err) => {
  logger.fatal({ err }, "Worker failed to start");
  Sentry.flush(2000).finally(() => process.exit(1));
});
