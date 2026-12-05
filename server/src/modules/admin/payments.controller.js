const pawapay = require("../../lib/pawapay");
const { ok, paginated } = require("../../utils/response");
const payments = require("../payments/services/payments.service");
const config = require("../payments/config/payments.config");

exports.callbackUrls = (req, res) => ok(res, config.callbackUrls("platform"));

exports.list = async (req, res) => {
  const { page, limit, account, ...filters } = req.valid.query;
  const { items, total } = await payments.listPayments({
    page,
    limit,
    ...filters,
    ...(account && { onPlatformAccount: account === "PLATFORM" }),
  });
  return paginated(res, items, { page, limit, total });
};

exports.get = async (req, res) =>
  ok(res, await payments.getPayment(req.valid.params.id));

exports.check = async (req, res) =>
  ok(res, await payments.checkStatus(req.valid.params.id));

exports.walletBalances = async (req, res) =>
  ok(res, await pawapay.platform().walletBalances());

exports.ledger = async (req, res) =>
  ok(res, await payments.ledgerSummary(req.valid.query));
