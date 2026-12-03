require("./helpers/setup");
process.env.SMTP_HOST = "smtp.test.local";
process.env.SMTP_FROM_EMAIL = "no-reply@marketflow.test";
process.env.SMTP_USER = "";
process.env.SMTP_PASSWORD = "";

const { randomUUID } = require("node:crypto");
const { describe, it, mock, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const nodemailer = require("nodemailer");
const { UnrecoverableError } = require("bullmq");

const sent = [];
let smtpReply;
mock.method(nodemailer, "createTransport", () => ({
  sendMail: (message) => {
    sent.push(message);
    return Promise.resolve(smtpReply(message));
  },
  verify: () => Promise.resolve(true),
  close: () => {},
}));

const JOB_NAMES = require("../src/queues/jobNames");
const email = require("../src/jobs/email.job");
const reports = require("../src/jobs/reports.job");
const { createProcessor } = require("../src/queues/processor");

const fakeJob = (name, data) => ({
  id: "test-1",
  name,
  data,
  updateProgress: () => Promise.resolve(),
});

const authCodeEmail = (overrides = {}) => ({
  template: "auth-code",
  purpose: "REGISTER",
  to: "cashier@shop.com",
  variables: { name: "Cashier", code: "123456", expiresInMinutes: 5 },
  ...overrides,
});

describe("email job", () => {
  const send = email.handlers[JOB_NAMES.EMAIL.SEND];

  beforeEach(() => {
    sent.length = 0;
    smtpReply = (message) => ({
      accepted: [message.to],
      rejected: [],
      messageId: "<test@marketflow>",
    });
  });

  it("renders and sends a valid email", async () => {
    const job = fakeJob(JOB_NAMES.EMAIL.SEND, authCodeEmail());

    assert.deepEqual(await send(job), { delivered: true });
    assert.equal(sent.length, 1);
    assert.equal(sent[0].to, "cashier@shop.com");
    assert.equal(sent[0].subject, "Register your MarketFlow account");
    assert.match(sent[0].text, /123456/);
    assert.deepEqual(sent[0].from, {
      name: "MarketFlow",
      address: "no-reply@marketflow.test",
    });
  });

  it("throws a retryable error when the SMTP server rejects the email", async () => {
    smtpReply = (message) => ({ accepted: [], rejected: [message.to] });
    const job = fakeJob(JOB_NAMES.EMAIL.SEND, authCodeEmail());

    await assert.rejects(
      send(job),
      (err) =>
        !(err instanceof UnrecoverableError) &&
        /did not accept/.test(err.message),
    );
  });

  it("rejects an invalid payload without retrying or sending", async () => {
    const job = fakeJob(JOB_NAMES.EMAIL.SEND, { template: "nope" });
    await assert.rejects(send(job), UnrecoverableError);
    assert.equal(sent.length, 0);
  });

  it("rejects an unknown template without retrying or sending", async () => {
    const job = fakeJob(
      JOB_NAMES.EMAIL.SEND,
      authCodeEmail({ template: "nope" }),
    );
    await assert.rejects(send(job), UnrecoverableError);
    assert.equal(sent.length, 0);
  });

  it("does not leak payload values in the error", async () => {
    const job = fakeJob(
      JOB_NAMES.EMAIL.SEND,
      authCodeEmail({ to: "secret-person" }),
    );
    await assert.rejects(
      send(job),
      (err) => !err.message.includes("secret-person"),
    );
  });
});

describe("reports job", () => {
  it("returns the file key", async () => {
    const companyId = randomUUID();
    const job = fakeJob(JOB_NAMES.REPORTS.EXPORT, {
      reportType: "sales",
      format: "csv",
      companyId,
      requestedBy: randomUUID(),
    });
    const result = await reports.handlers[JOB_NAMES.REPORTS.EXPORT](job);
    assert.equal(result.fileKey, `reports/${companyId}/test-1.csv`);
  });
});

describe("createProcessor", () => {
  it("fails permanently for an unknown job name", () => {
    const process = createProcessor(email.handlers);
    assert.throws(
      () => process(fakeJob("unknown-job", {})),
      UnrecoverableError,
    );
  });
});
