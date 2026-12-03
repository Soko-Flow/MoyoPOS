const app = require("./app");
const Sentry = require("@sentry/node");
const env = require("./src/config/env");
const logger = require("./src/lib/logger");
const { closeRedis } = require("./src/lib/redis");
const { closeQueues } = require("./src/queues");
const { disconnectPrisma } = require("./src/lib/database");
require("./src/lib/geoip").loadGeoip();
const {
  closeStreams,
} = require("./src/modules/notifications/notification.hub");

const server = app.listen(env.PORT, () => {
  logger.info({ port: env.PORT, env: env.NODE_ENV }, "Server started");
});

const fatal = (message) => (err) => {
  logger.fatal({ err }, message);
  Sentry.flush(2000).finally(() => process.exit(1));
};
process.on("unhandledRejection", fatal("Unhandled promise rejection"));
process.on("uncaughtException", fatal("Uncaught exception"));

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    logger.info({ signal }, "Shutting down");
    const force = setTimeout(() => process.exit(1), 10000);
    force.unref();
    void closeStreams().finally(() =>
      server.close(async () => {
        await closeQueues();
        await disconnectPrisma();
        await closeRedis();
        await Sentry.close(2000);
        process.exit(0);
      }),
    );
  });
}
