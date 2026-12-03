const { randomUUID } = require("node:crypto");
const logger = require("../src/lib/logger");
const { enqueue, closeQueues } = require("../src/queues");
const { closeRedis } = require("../src/lib/redis");
const JOB_NAMES = require("../src/queues/jobNames");

async function main() {
  const good = await enqueue("email", JOB_NAMES.EMAIL.SEND, {
    template: "auth-code",
    purpose: "REGISTER",
    to: "demo@example.com",
    variables: { name: "Demo", code: "123456", expiresInMinutes: 5 },
  });
  const bad = await enqueue("email", JOB_NAMES.EMAIL.SEND, {
    template: "nope",
  });
  const report = await enqueue("reports", JOB_NAMES.REPORTS.EXPORT, {
    reportType: "sales",
    format: "csv",
    companyId: randomUUID(),
    requestedBy: randomUUID(),
  });
  logger.info(
    { good: good.id, bad: bad.id, report: report.id },
    "Demo jobs enqueued",
  );
}

main()
  .catch((err) => {
    logger.error({ err }, "Demo failed");
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeQueues();
    await closeRedis();
  });
