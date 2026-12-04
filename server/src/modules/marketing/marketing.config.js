const env = require("../../config/env");
const { AppError } = require("../../errors");

const notConfigured = (what) =>
  new AppError(`${what} is not configured`, {
    statusCode: 503,
    code: "MARKETING_NOT_CONFIGURED",
  });

module.exports = {
  unsubscribeSecret() {
    if (!env.MARKETING_UNSUBSCRIBE_SECRET) throw notConfigured("Unsubscribe");
    return env.MARKETING_UNSUBSCRIBE_SECRET;
  },
  publicApiUrl() {
    if (!env.PUBLIC_API_URL) throw notConfigured("PUBLIC_API_URL");
    return env.PUBLIC_API_URL.replace(/\/+$/, "");
  },
  snsTopicArn() {
    if (!env.SES_SNS_TOPIC_ARN) throw notConfigured("The SES webhook");
    return env.SES_SNS_TOPIC_ARN;
  },

  ensureSending() {
    const missing = [
      "MARKETING_SMTP_HOST",
      "MARKETING_FROM_EMAIL",
      "MARKETING_POSTAL_ADDRESS",
      "PUBLIC_API_URL",
      "MARKETING_UNSUBSCRIBE_SECRET",
    ].filter((name) => !env[name]);
    if (missing.length)
      throw new AppError("Marketing email is not configured", {
        statusCode: 503,
        code: "MARKETING_NOT_CONFIGURED",
        details: { missing },
      });
  },
  postalAddress() {
    if (!env.MARKETING_POSTAL_ADDRESS)
      throw notConfigured("MARKETING_POSTAL_ADDRESS");
    return env.MARKETING_POSTAL_ADDRESS;
  },
};
