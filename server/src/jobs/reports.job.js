const { z } = require("zod");
const JOB_NAMES = require("../queues/jobNames");
const { parsePayload } = require("../queues/processor");

const exportReportPayload = z.object({
  reportType: z.enum(["sales", "stock", "payments"]),
  format: z.enum(["csv", "pdf"]),
  companyId: z.string().uuid(),
  requestedBy: z.string().uuid(),
  filters: z.record(z.string(), z.unknown()).default({}),
});

async function exportReport(job) {
  const p = parsePayload(exportReportPayload, job);
  await job.updateProgress(10);
  // TODO: query the data, build the file, upload it to storage
  await job.updateProgress(100);
  return { fileKey: `reports/${p.companyId}/${job.id}.${p.format}` };
}

module.exports = {
  handlers: { [JOB_NAMES.REPORTS.EXPORT]: exportReport },
};
