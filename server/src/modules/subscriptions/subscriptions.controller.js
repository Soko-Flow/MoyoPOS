const {
  ok,
  created,
  accepted,
  paginated,
  file,
} = require("../../utils/response");
const clientContext = require("../../utils/clientContext");
const subscriptions = require("./services/subscriptions.service");
const billing = require("../billing/services/billing.service");

const paymentInput = (req) => ({
  ...req.valid.body,
  idempotencyKey: req.valid.headers["idempotency-key"],
});

exports.get = async (req, res) =>
  ok(res, await subscriptions.getSubscription(req.company.id));

exports.start = async (req, res) =>
  created(
    res,
    await subscriptions.startFirstPlan(
      req.company.id,
      req.user,
      req.valid.body,
      clientContext(req),
    ),
  );

exports.quote = async (req, res) =>
  ok(res, await subscriptions.quote(req.company.id, req.valid.query));

exports.paymentOptions = async (req, res) =>
  ok(res, await subscriptions.paymentOptions(req.company.id));

exports.predictProvider = async (req, res) =>
  ok(res, await subscriptions.predictProvider(req.company.id, req.valid.body));

exports.checkout = async (req, res) =>
  accepted(
    res,
    await subscriptions.checkout(
      req.company.id,
      req.user,
      paymentInput(req),
      clientContext(req),
    ),
  );

exports.upgrade = async (req, res) =>
  accepted(
    res,
    await subscriptions.upgrade(
      req.company.id,
      req.user,
      paymentInput(req),
      clientContext(req),
    ),
  );

exports.changePlan = async (req, res) =>
  ok(
    res,
    await subscriptions.changePlan(
      req.company.id,
      req.user,
      req.valid.body,
      clientContext(req),
    ),
  );

exports.cancelScheduledChange = async (req, res) =>
  ok(
    res,
    await subscriptions.cancelScheduledChange(
      req.company.id,
      req.user,
      clientContext(req),
    ),
  );

exports.cancel = async (req, res) =>
  ok(
    res,
    await subscriptions.cancelRenewal(
      req.company.id,
      req.user,
      clientContext(req),
    ),
  );

exports.resume = async (req, res) =>
  ok(
    res,
    await subscriptions.resumeRenewal(
      req.company.id,
      req.user,
      clientContext(req),
    ),
  );

exports.listInvoices = async (req, res) => {
  const { page, limit } = req.valid.query;
  const { items, total } = await subscriptions.listInvoices(req.company.id, {
    page,
    limit,
  });
  return paginated(res, items, { page, limit, total });
};

exports.getInvoice = async (req, res) =>
  ok(
    res,
    await subscriptions.getInvoice(req.company.id, req.valid.params.invoiceId),
  );

exports.invoicePdf = async (req, res) =>
  file(
    res,
    await billing.subscriptionDocument(
      req.company.id,
      req.valid.params.invoiceId,
      "invoice",
    ),
  );

exports.receiptPdf = async (req, res) =>
  file(
    res,
    await billing.subscriptionDocument(
      req.company.id,
      req.valid.params.invoiceId,
      "receipt",
    ),
  );

exports.checkInvoice = async (req, res) =>
  ok(
    res,
    await subscriptions.checkInvoice(
      req.company.id,
      req.valid.params.invoiceId,
    ),
  );
