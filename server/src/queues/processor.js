const { UnrecoverableError } = require("bullmq");

function parsePayload(schema, job) {
  const result = schema.safeParse(job.data);
  if (!result.success) {
    const fields = result.error.issues.map((i) => i.path.join(".")).join(", ");
    throw new UnrecoverableError(`Invalid payload for ${job.name}: ${fields}`);
  }
  return result.data;
}

function createProcessor(handlers) {
  return (job) => {
    const handler = handlers[job.name];
    if (!handler) {
      throw new UnrecoverableError(`No handler for job "${job.name}"`);
    }
    return handler(job);
  };
}

module.exports = { parsePayload, createProcessor };
