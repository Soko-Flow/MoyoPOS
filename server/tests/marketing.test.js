require("./helpers/setup");
process.env.MARKETING_UNSUBSCRIBE_SECRET =
  "test-unsubscribe-secret-0123456789abcdef";
process.env.PUBLIC_API_URL = "https://api.test.marketflows.com";
process.env.SES_SNS_TOPIC_ARN =
  "arn:aws:sns:eu-west-1:123456789012:marketflow-ses-events";

const { generateKeyPairSync, createSign, randomUUID } = require("node:crypto");
const { describe, it, mock, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const sns = require("../src/lib/sns");
const marketingService = require("../src/modules/marketing/marketing.service");
const tokens = require("../src/modules/marketing/marketing.tokens");
const app = require("../app");

afterEach(() => mock.restoreAll());

const TOPIC = process.env.SES_SNS_TOPIC_ARN;
const CERT_URL =
  "https://sns.eu-west-1.amazonaws.com/SimpleNotificationService-0123456789abcdef.pem";
const { privateKey, publicKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
});
const PUBLIC_PEM = publicKey.export({ type: "spki", format: "pem" });

function signed(fields) {
  const message = {
    SignatureVersion: "2",
    SigningCertURL: CERT_URL,
    Timestamp: new Date().toISOString(),
    MessageId: randomUUID(),
    TopicArn: TOPIC,
    ...fields,
  };
  message.Signature = createSign("RSA-SHA256")
    .update(sns.stringToSign(message))
    .sign(privateKey, "base64");
  return message;
}

const post = (body) =>
  request(app)
    .post("/api/v1/webhooks/ses")
    .set("Content-Type", "text/plain; charset=UTF-8")
    .send(JSON.stringify(body));

describe("unsubscribe tokens", () => {
  it("round-trips a user id", () => {
    const id = randomUUID();
    assert.equal(tokens.readUnsubscribeToken(tokens.unsubscribeToken(id)), id);
  });

  it("rejects a changed id or signature", () => {
    const token = tokens.unsubscribeToken(randomUUID());
    const [, mac] = token.split(".");
    assert.equal(tokens.readUnsubscribeToken(`${randomUUID()}.${mac}`), null);
    assert.equal(tokens.readUnsubscribeToken(`${token}x`), null);
    assert.equal(tokens.readUnsubscribeToken("nope"), null);
  });

  it("builds the link on the public API URL", () => {
    const id = randomUUID();
    assert.equal(
      tokens.unsubscribeUrl(id),
      `https://api.test.marketflows.com/api/v1/email/unsubscribe/${tokens.unsubscribeToken(id)}`,
    );
  });
});

describe("SNS signatures", () => {
  it("builds the string to sign in the documented order", () => {
    const base = {
      Type: "Notification",
      MessageId: "m",
      TopicArn: "t",
      Message: "hi",
      Timestamp: "ts",
    };
    assert.equal(
      sns.stringToSign({ ...base, Subject: "s" }),
      "Message\nhi\nMessageId\nm\nSubject\ns\nTimestamp\nts\nTopicArn\nt\nType\nNotification\n",
    );
    assert.equal(
      sns.stringToSign(base),
      "Message\nhi\nMessageId\nm\nTimestamp\nts\nTopicArn\nt\nType\nNotification\n",
    );
  });

  it("accepts a correctly signed message", async () => {
    const fetchCert = mock.method(sns, "fetchCertificate", () =>
      Promise.resolve(PUBLIC_PEM),
    );
    const message = signed({ Type: "Notification", Message: "{}" });
    assert.equal(await sns.verifyMessage(message), true);
    assert.equal(fetchCert.mock.callCount(), 1);
  });

  it("rejects a changed message", async () => {
    mock.method(sns, "fetchCertificate", () => Promise.resolve(PUBLIC_PEM));
    const message = signed({ Type: "Notification", Message: "{}" });
    assert.equal(
      await sns.verifyMessage({ ...message, Message: '{"x":1}' }),
      false,
    );
  });

  it("never downloads a certificate from outside AWS", async () => {
    const fetchCert = mock.method(sns, "fetchCertificate", () =>
      Promise.resolve(PUBLIC_PEM),
    );
    for (const url of [
      "https://evil.example.com/SimpleNotificationService-abc.pem",
      "http://sns.eu-west-1.amazonaws.com/SimpleNotificationService-abc.pem",
      "https://sns.eu-west-1.amazonaws.com.evil.com/SimpleNotificationService-abc.pem",
      "https://sns.eu-west-1.amazonaws.com/other.pem",
    ]) {
      const message = signed({
        Type: "Notification",
        Message: "{}",
        SigningCertURL: url,
      });
      assert.equal(await sns.verifyMessage(message), false);
    }
    assert.equal(fetchCert.mock.callCount(), 0);
  });

  it("rejects an unknown signature version", async () => {
    mock.method(sns, "fetchCertificate", () => Promise.resolve(PUBLIC_PEM));
    const message = signed({
      Type: "Notification",
      Message: "{}",
      SignatureVersion: "3",
    });
    assert.equal(await sns.verifyMessage(message), false);
  });
});

describe("SES webhook", () => {
  it("rejects another topic before checking the signature", async () => {
    const verify = mock.method(sns, "verifyMessage", () =>
      Promise.resolve(true),
    );
    const res = await post(
      signed({
        Type: "Notification",
        Message: "{}",
        TopicArn: "arn:aws:sns:eu-west-1:123456789012:other",
      }),
    );
    assert.equal(res.status, 403);
    assert.equal(verify.mock.callCount(), 0);
  });

  it("rejects a bad signature", async () => {
    mock.method(sns, "verifyMessage", () => Promise.resolve(false));
    const handle = mock.method(marketingService, "handleSesEvent", () =>
      Promise.resolve({}),
    );
    const res = await post(signed({ Type: "Notification", Message: "{}" }));
    assert.equal(res.status, 403);
    assert.equal(handle.mock.callCount(), 0);
  });

  it("confirms the subscription", async () => {
    mock.method(sns, "verifyMessage", () => Promise.resolve(true));
    const confirm = mock.method(sns, "confirmSubscription", () =>
      Promise.resolve(),
    );
    const url =
      "https://sns.eu-west-1.amazonaws.com/?Action=ConfirmSubscription&Token=abc";
    const res = await post(
      signed({
        Type: "SubscriptionConfirmation",
        Message: "confirm",
        SubscribeURL: url,
        Token: "abc",
      }),
    );
    assert.equal(res.status, 200);
    assert.deepEqual(confirm.mock.calls[0].arguments, [url]);
  });

  it("passes SES events on", async () => {
    mock.method(sns, "verifyMessage", () => Promise.resolve(true));
    const handle = mock.method(marketingService, "handleSesEvent", () =>
      Promise.resolve({ type: "Bounce", suppressed: 1 }),
    );
    const event = { eventType: "Bounce", bounce: { bounceType: "Permanent" } };
    const res = await post(
      signed({ Type: "Notification", Message: JSON.stringify(event) }),
    );
    assert.equal(res.status, 200);
    assert.deepEqual(handle.mock.calls[0].arguments, [event]);
  });
});

describe("unsubscribe link", () => {
  it("GET only shows a confirmation button", async () => {
    const unsubscribe = mock.method(
      marketingService,
      "unsubscribeWithToken",
      () => Promise.resolve(true),
    );
    const res = await request(app).get(
      `/api/v1/email/unsubscribe/${tokens.unsubscribeToken(randomUUID())}`,
    );
    assert.equal(res.status, 200);
    assert.match(res.headers["content-type"], /text\/html/);
    assert.match(res.text, /<form method="post">/);
    assert.equal(unsubscribe.mock.callCount(), 0);
  });

  it("one-click POST unsubscribes without a redirect", async () => {
    const token = tokens.unsubscribeToken(randomUUID());
    const unsubscribe = mock.method(
      marketingService,
      "unsubscribeWithToken",
      () => Promise.resolve(true),
    );
    const res = await request(app)
      .post(`/api/v1/email/unsubscribe/${token}`)
      .type("form")
      .send("List-Unsubscribe=One-Click");
    assert.equal(res.status, 200);
    assert.equal(unsubscribe.mock.calls[0].arguments[0], token);
  });

  it("shows an error page for a bad link", async () => {
    const res = await request(app).get("/api/v1/email/unsubscribe/not-a-token");
    assert.equal(res.status, 400);
    assert.match(res.text, /This link doesn/);
  });
});
