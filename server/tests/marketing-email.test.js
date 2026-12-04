require("./helpers/setup");
process.env.MARKETING_POSTAL_ADDRESS =
  "MarketFlow, 1 Example Street, Goma, DR Congo";
process.env.MARKETING_SMTP_HOST = "email-smtp.eu-west-1.amazonaws.com";
process.env.MARKETING_FROM_EMAIL = "news@news.marketflows.com";
process.env.MARKETING_SES_CONFIGURATION_SET = "marketflow-marketing";
process.env.MARKETING_SMTP_USER = "";
process.env.MARKETING_SMTP_PASSWORD = "";

const { describe, it, mock, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const nodemailer = require("nodemailer");

const SES_ID = "0100018b5c3c0a4f-12ab34cd-5678-90ef-abcd-1234567890ab-000000";
const sent = [];
let transportOptions;
let reply;
mock.method(nodemailer, "createTransport", (options) => {
  transportOptions = options;
  return {
    sendMail: (message) => {
      sent.push(message);
      return Promise.resolve(reply(message));
    },
    close: () => {},
  };
});

const { renderMarketingEmail } = require("../src/emails/marketing");
const marketingMailer = require("../src/lib/marketingMailer");

const LINK =
  "https://api.test.marketflows.com/api/v1/email/unsubscribe/abc.def";

describe("marketing email", () => {
  beforeEach(() => {
    sent.length = 0;
    reply = (message) => ({
      accepted: [message.to],
      rejected: [],
      messageId: "<local@marketflow>",
      response: `250 Ok ${SES_ID}`,
    });
  });

  it("renders Markdown without raw HTML or script links", () => {
    const { html, text } = renderMarketingEmail({
      subject: "News",
      preheader: "Short preview",
      bodyMarkdown:
        "# Hi\n\n<script>alert(1)</script>\n\n[bad](javascript:alert(1)) and [good](https://marketflows.com)",
      unsubscribeUrl: LINK,
    });
    assert.doesNotMatch(html, /<script>/);
    assert.match(html, /&lt;script&gt;/);
    assert.doesNotMatch(html, /href="javascript:/);
    assert.match(
      html,
      /<a href="https:\/\/marketflows\.com"[^>]*target="_blank"[^>]*>good<\/a>/,
    );
    assert.match(html, /Short preview/);
    assert.ok(html.includes(LINK));
    assert.match(html, /1 Example Street/);
    assert.match(text, /Unsubscribe: https:\/\/api\.test\.marketflows\.com/);
    assert.match(text, /1 Example Street/);
  });

  it("sends with one-click unsubscribe and the SES configuration set", async () => {
    const result = await marketingMailer.sendMarketingMail({
      to: "reader@example.com",
      subject: "News",
      html: "<p>Hi</p>",
      text: "Hi",
      unsubscribeUrl: LINK,
    });
    assert.equal(result.sesMessageId, SES_ID);
    const [message] = sent;
    assert.equal(message.headers["List-Unsubscribe"], `<${LINK}>`);
    assert.equal(
      message.headers["List-Unsubscribe-Post"],
      "List-Unsubscribe=One-Click",
    );
    assert.equal(
      message.headers["X-SES-CONFIGURATION-SET"],
      "marketflow-marketing",
    );
    assert.deepEqual(message.from, {
      name: "MarketFlow",
      address: "news@news.marketflows.com",
    });
    assert.equal(transportOptions.requireTLS, true);
    assert.equal(transportOptions.secure, false);
  });

  it("fails when SES refuses the recipient", async () => {
    reply = (message) => ({
      accepted: [],
      rejected: [message.to],
      response: "554 no",
    });
    await assert.rejects(
      marketingMailer.sendMarketingMail({
        to: "reader@example.com",
        subject: "News",
        html: "<p>Hi</p>",
        text: "Hi",
        unsubscribeUrl: LINK,
      }),
      /did not accept/,
    );
  });
});
