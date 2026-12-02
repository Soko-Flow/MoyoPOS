const { z } = require("zod");
const logger = require("../lib/logger").child({ module: "jobs.email" });
const JOB_NAMES = require("../queues/jobNames");
const { parsePayload } = require("../queues/processor");

const sendEmailPayload = z.object({
  template: z.enum(["verify-email", "reset-password", "receipt"]),
  to: z.string().email(),
  variables: z.record(z.string(), z.unknown()).default({}),
});

async function sendEmail(job) {
  const payload = parsePayload(sendEmailPayload, job);
  await job.updateProgress(50);
  // TODO: call the email provider (Resend, Postmark...) here
  await job.updateProgress(100);
  logger.info(
    { jobId: job.id, template: payload.template },
    "Email sent (stub)",
  );
  return { delivered: true };
}

module.exports = {
  handlers: { [JOB_NAMES.EMAIL.SEND]: sendEmail },
};
