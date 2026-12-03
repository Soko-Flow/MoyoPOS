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
};
