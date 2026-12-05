const { z } = require("zod");
const JOB_NAMES = require("../queues/jobNames");
const { parsePayload } = require("../queues/processor");
const payments = require("../modules/payments/services/payments.service");
const accounts = require("../modules/payments/services/accounts.service");
// Also registers the SUBSCRIPTION settle handler in the worker.
const subscriptions = require("../modules/subscriptions/services/subscriptions.service");
// Registers the SALE settle handler (receipts and refund receipts).
require("../modules/billing/services/billing.service");

const settlePayload = z.object({ paymentId: z.string().uuid() });

const handlers = {
  [JOB_NAMES.PAYMENTS.RECONCILE]: () => payments.reconcileDue(),
  [JOB_NAMES.PAYMENTS.SETTLE]: (job) =>
    payments.settle(parsePayload(settlePayload, job).paymentId),
  [JOB_NAMES.PAYMENTS.REFRESH_ACCOUNTS]: () => accounts.refreshAccounts(),
  [JOB_NAMES.PAYMENTS.SUBSCRIPTIONS_TICK]: () => subscriptions.tick(),
};

module.exports = { handlers };
