const { z } = require("zod");
const JOB_NAMES = require("../queues/jobNames");
const { parsePayload } = require("../queues/processor");
const payments = require("../modules/payments/services/payments.service");

const settlePayload = z.object({ paymentId: z.string().uuid() });

const handlers = {
  [JOB_NAMES.PAYMENTS.RECONCILE]: () => payments.reconcileDue(),
  [JOB_NAMES.PAYMENTS.SETTLE]: (job) =>
    payments.settle(parsePayload(settlePayload, job).paymentId),
};

module.exports = { handlers };
