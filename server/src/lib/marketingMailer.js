const nodemailer = require("nodemailer");
const env = require("../config/env");
const { AppError } = require("../errors");

const SES_REPLY = /^250 Ok (\S+)/i;

let transporter;

const notConfigured = (message) =>
  new AppError(message, { statusCode: 503, code: "MARKETING_NOT_CONFIGURED" });

function getTransporter() {
  if (transporter) return transporter;
  if (!env.MARKETING_SMTP_HOST || !env.MARKETING_FROM_EMAIL)
    throw notConfigured("Marketing email is not configured");
  if (Boolean(env.MARKETING_SMTP_USER) !== Boolean(env.MARKETING_SMTP_PASSWORD))
    throw notConfigured(
      "Marketing SMTP username and password must be configured together",
    );

  const port = env.MARKETING_SMTP_PORT;
  transporter = nodemailer.createTransport({
    host: env.MARKETING_SMTP_HOST,
    port,
    secure: port === 465 || port === 2465,
    requireTLS: true,
    ...(env.MARKETING_SMTP_USER && {
      auth: {
        user: env.MARKETING_SMTP_USER,
        pass: env.MARKETING_SMTP_PASSWORD,
      },
    }),
    pool: true,
    maxConnections: 3,
    maxMessages: 100,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 30_000,
  });
  return transporter;
}

const marketingMailer = {
  async sendMarketingMail({ to, subject, html, text, unsubscribeUrl }) {
    const info = await getTransporter().sendMail({
      from: {
        name: env.MARKETING_FROM_NAME,
        address: env.MARKETING_FROM_EMAIL,
      },
      ...(env.MARKETING_REPLY_TO && { replyTo: env.MARKETING_REPLY_TO }),
      to,
      subject,
      html,
      text,
      headers: {
        "List-Unsubscribe": `<${unsubscribeUrl}>`,
        "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
        ...(env.MARKETING_SES_CONFIGURATION_SET && {
          "X-SES-CONFIGURATION-SET": env.MARKETING_SES_CONFIGURATION_SET,
        }),
      },
    });
    if (info.rejected?.length || !info.accepted?.length)
      throw new Error("SMTP server did not accept the marketing email");
    return {
      messageId: info.messageId,
      sesMessageId:
        SES_REPLY.exec(String(info.response ?? "").trim())?.[1] ?? null,
    };
  },

  closeMarketingMailer() {
    if (!transporter) return;
    transporter.close();
    transporter = undefined;
  },
};

module.exports = marketingMailer;
