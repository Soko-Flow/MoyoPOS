const env = require("./src/config/env");
const Sentry = require("@sentry/node");

Sentry.init({
  dsn: env.SENTRY_DSN,
  enabled: Boolean(env.SENTRY_DSN),
  environment: env.NODE_ENV,
  release: env.SENTRY_RELEASE,
  tracesSampleRate: env.SENTRY_TRACES_SAMPLE_RATE,
  sendDefaultPii: false,
  integrations: [Sentry.expressIntegration({ shouldHandleError: () => false })],
  beforeSend(event) {
    if (event.request) {
      delete event.request.cookies;
      delete event.request.data;
      if (event.request.headers) {
        delete event.request.headers.authorization;
        delete event.request.headers.cookie;
      }
    }
    return event;
  },
});

module.exports = Sentry;
