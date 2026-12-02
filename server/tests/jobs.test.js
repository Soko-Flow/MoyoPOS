require("./helpers/setup");
const { randomUUID } = require("node:crypto");
const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { UnrecoverableError } = require("bullmq");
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

describe("email job", () => {
  const send = email.handlers[JOB_NAMES.EMAIL.SEND];

  it("sends a valid email", async () => {
    const job = fakeJob(JOB_NAMES.EMAIL.SEND, {
      template: "verify-email",
      to: "cashier@shop.com",
    });
    assert.deepEqual(await send(job), { delivered: true });
  });

  it("rejects an invalid payload without retrying", async () => {
    const job = fakeJob(JOB_NAMES.EMAIL.SEND, { template: "nope" });
    await assert.rejects(send(job), UnrecoverableError);
  });

  it("does not leak payload values in the error", async () => {
    const job = fakeJob(JOB_NAMES.EMAIL.SEND, {
      template: "verify-email",
      to: "secret-person",
    });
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
