const { z } = require("zod");
const logger = require("../lib/logger").child({ module: "jobs.email" });
const { sendMail } = require("../lib/mailer");
const { renderEmail } = require("../emails");
const JOB_NAMES = require("../queues/jobNames");
const { parsePayload } = require("../queues/processor");

const sendEmailPayload = z
  .object({
    template: z.string().trim().min(1).max(100),
    purpose: z.string().trim().min(1).max(50).optional(),
    to: z.string().email(),
    variables: z.record(z.string(), z.unknown()).default({}),
  })
  .strict();

async function sendEmail(job) {
  const payload = parsePayload(sendEmailPayload, job);
  // Some templates (billing documents) render PDFs, so this may be a promise.
  const message = await renderEmail(payload);

  await job.updateProgress(50);

  const info = await sendMail({
    to: payload.to,
    ...message,
  });

  if (info.rejected?.length || !info.accepted?.length) {
    throw new Error("SMTP server did not accept the email");
  }

  await job.updateProgress(100);

  logger.info(
    {
      jobId: job.id,
      template: payload.template,
      purpose: payload.purpose,
      messageId: info.messageId,
    },
    "Email sent",
  );

  return { delivered: true };
}

module.exports = {
  handlers: { [JOB_NAMES.EMAIL.SEND]: sendEmail },
};
