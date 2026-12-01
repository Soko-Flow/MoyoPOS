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
      const { headers = {}, url } = event.request;
      delete event.request.cookies;
      delete event.request.data;
      delete event.request.query_string;
      if (url) event.request.url = url.split("?")[0];
      event.request.headers = {
        "user-agent": headers["user-agent"],
        "content-type": headers["content-type"],
        "x-request-id": headers["x-request-id"],
      };
    }
    return event;
  },
});

module.exports = Sentry;
