const { ok, accepted } = require("../../utils/response");
const clientContext = require("../../utils/clientContext");
const rates = require("./exchange-rates.service");

exports.list = async (req, res) => ok(res, await rates.list());

exports.set = async (req, res) => {
  const result = await rates.set(
    req.user,
    req.valid.params.country,
    req.valid.body,
    clientContext(req),
  );
  return result?.approvalRequired ? accepted(res, result) : ok(res, result);
};
