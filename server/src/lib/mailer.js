const nodemailer = require("nodemailer");
const env = require("../config/env");
const { AppError } = require("../errors");

let transporter;

function getTransporter() {
  if (transporter) return transporter;

  if (!env.SMTP_HOST || !env.SMTP_FROM_EMAIL) {
    throw new AppError("Email delivery is not configured", {
      statusCode: 503,
      code: "EMAIL_NOT_CONFIGURED",
    });
  }

  if (Boolean(env.SMTP_USER) !== Boolean(env.SMTP_PASSWORD)) {
    throw new AppError(
      "SMTP username and password must be configured together",
      {
        statusCode: 503,
        code: "SMTP_CONFIGURATION_INVALID",
      },
    );
  }

  transporter = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_SECURE,
    ...(env.SMTP_USER && {
      auth: {
        user: env.SMTP_USER,
        pass: env.SMTP_PASSWORD,
      },
    }),
    pool: true,
    maxConnections: 5,
    maxMessages: 100,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 30_000,
  });

  return transporter;
}

function sendMail(message) {
  return getTransporter().sendMail({
    ...message,
    from: {
      name: env.SMTP_FROM_NAME,
      address: env.SMTP_FROM_EMAIL,
    },
  });
}

function verifyMailer() {
  return getTransporter().verify();
}

function closeMailer() {
  if (!transporter) return;

  transporter.close();
  transporter = undefined;
}

module.exports = { sendMail, verifyMailer, closeMailer };
