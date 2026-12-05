const {
  ok,
  created,
  noContent,
  paginated,
  file,
} = require("../../../utils/response");
const clientContext = require("../../../utils/clientContext");
const accounts = require("../services/accounts.service");
const payments = require("../services/payments.service");
const billing = require("../../billing/services/billing.service");

exports.getAccount = async (req, res) =>
  ok(res, await accounts.getAccount(req.company.id));

exports.connectAccount = async (req, res) =>
  ok(
    res,
    await accounts.connectAccount(
      req.company.id,
      req.valid.body,
      req.user.id,
      clientContext(req),
    ),
  );

exports.updateAccount = async (req, res) =>
  ok(
    res,
    await accounts.updateAccount(
      req.company.id,
      req.valid.body,
      req.user.id,
      clientContext(req),
    ),
  );

exports.testAccount = async (req, res) =>
  ok(res, await accounts.testAccount(req.company.id));

exports.configuration = async (req, res) =>
  ok(res, await accounts.getConfiguration(req.company.id));

exports.wallets = async (req, res) =>
  ok(res, await accounts.getWallets(req.company.id, req.valid.query));

exports.availability = async (req, res) =>
  ok(res, await accounts.getAvailability(req.company.id, req.valid.query));

exports.disconnectAccount = async (req, res) => {
  await accounts.disconnectAccount(
    req.company.id,
    req.user.id,
    clientContext(req),
  );
  return noContent(res);
};

exports.list = async (req, res) => {
  const { page, limit, ...filters } = req.valid.query;
  const { items, total } = await payments.listPayments({
    companyId: req.company.id,
    page,
    limit,
    ...filters,
  });
  return paginated(res, items, { page, limit, total });
};

exports.get = async (req, res) =>
  ok(
    res,
    await payments.getPayment(req.valid.params.paymentId, {
      companyId: req.company.id,
    }),
  );

exports.receipt = async (req, res) =>
  file(
    res,
    await billing.paymentReceipt(req.company.id, req.valid.params.paymentId),
  );

exports.check = async (req, res) =>
  ok(
    res,
    await payments.checkStatus(req.valid.params.paymentId, {
      companyId: req.company.id,
    }),
  );

exports.deposit = async (req, res) =>
  created(
    res,
    await payments.requestDeposit(
      {
        ...req.valid.body,
        companyId: req.company.id,
        purpose: "SALE",
        idempotencyKey: req.valid.headers["idempotency-key"],
        initiatedById: req.user.id,
      },
      clientContext(req),
    ),
  );

exports.refund = async (req, res) =>
  created(
    res,
    await payments.requestRefund(
      req.valid.params.paymentId,
      {
        ...req.valid.body,
        companyId: req.company.id,
        initiatedById: req.user.id,
      },
      clientContext(req),
    ),
  );
