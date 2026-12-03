const logger = require("../../lib/logger").child({ module: "marketing" });
const sns = require("../../lib/sns");
const { ok } = require("../../utils/response");
const clientContext = require("../../utils/clientContext");
const { BadRequestError, ForbiddenError } = require("../../errors");
const { escapeHtml } = require("../../emails/layout");
const config = require("./marketing.config");
const marketingService = require("./marketing.service");
const { readUnsubscribeToken } = require("./marketing.tokens");

const PAGE_CSP =
  "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'";

const INVALID = {
  title: "This link doesn't work",
  message:
    "The unsubscribe link is incomplete or was changed. Use the link from the email again, or turn off news and offers in MarketFlow under Settings → Notifications.",
};

function sendPage(res, status, { title, message, button }) {
  res.status(status).set({
    "Content-Type": "text/html; charset=utf-8",
    "Content-Security-Policy": PAGE_CSP,
    "Cache-Control": "no-store",
    "X-Robots-Tag": "noindex",
  }).send(`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)} · MarketFlow</title>
<style>
body{margin:0;background:#fff;color:#1d1d1f;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif}
main{max-width:480px;margin:80px auto;padding:0 24px}
h1{margin:0 0 12px;font-size:22px;font-weight:600}
p{margin:0 0 24px;color:#666;font-size:14px;line-height:1.55}
button{padding:10px 18px;border:0;background:#111;color:#fff;font:inherit;font-size:14px;cursor:pointer}
</style>
</head>
<body><main>
<h1>${escapeHtml(title)}</h1>
<p>${escapeHtml(message)}</p>
${button ? `<form method="post"><button type="submit">${escapeHtml(button)}</button></form>` : ""}
</main></body>
</html>`);
}

exports.getConsent = async (req, res) =>
  ok(res, await marketingService.getConsent(req.user.id));

exports.setConsent = async (req, res) =>
  ok(
    res,
    await marketingService.updateConsent(
      req.user.id,
      req.valid.body.subscribed,
      clientContext(req),
    ),
  );

exports.unsubscribePage = (req, res) => {
  if (!readUnsubscribeToken(req.valid.params.token))
    return sendPage(res, 400, INVALID);
  return sendPage(res, 200, {
    title: "Unsubscribe from MarketFlow news?",
    message:
      "You'll stop getting product news and offers by email. Security alerts and sign-in codes still arrive.",
    button: "Unsubscribe",
  });
};

exports.unsubscribe = async (req, res) => {
  const done = await marketingService.unsubscribeWithToken(
    req.valid.params.token,
    clientContext(req),
  );
  if (!done) return sendPage(res, 400, INVALID);
  return sendPage(res, 200, {
    title: "You're unsubscribed",
    message:
      "You won't get MarketFlow news and offers by email any more. You can turn them back on in MarketFlow under Settings → Notifications.",
  });
};

exports.sesWebhook = async (req, res) => {
  const topicArn = config.snsTopicArn();

  let message;
  try {
    message = typeof req.body === "string" ? JSON.parse(req.body) : req.body;
  } catch {
    throw new BadRequestError("Invalid SNS message");
  }
  if (!message || typeof message !== "object" || message.TopicArn !== topicArn)
    throw new ForbiddenError("Unknown SNS topic");
  if (!(await sns.verifyMessage(message)))
    throw new ForbiddenError("Invalid SNS signature");

  if (message.Type === "SubscriptionConfirmation") {
    await sns.confirmSubscription(message.SubscribeURL);
    logger.info({ topicArn }, "SES webhook subscription confirmed");
  } else if (message.Type === "Notification") {
    let event;
    try {
      event = JSON.parse(message.Message);
    } catch {
      throw new BadRequestError("Invalid SES event");
    }
    const result = await marketingService.handleSesEvent(event);
    logger.info({ snsMessageId: message.MessageId, ...result }, "SES event");
  } else {
    logger.warn({ type: message.Type, topicArn }, "SES webhook message");
  }
  return ok(res, { received: true });
};
