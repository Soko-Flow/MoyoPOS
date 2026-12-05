const { ok, created, accepted, noContent } = require("../../utils/response");
const clientContext = require("../../utils/clientContext");
const plans = require("./plans.service");

exports.listPlans = async (req, res) =>
  ok(res, await plans.list(req.valid.query));

exports.limitCatalogue = (req, res) => ok(res, plans.limitCatalogue());

exports.getPlan = async (req, res) =>
  ok(res, await plans.get(req.valid.params.id));

exports.createPlan = async (req, res) => {
  const plan = await plans.create(req.user, req.valid.body, clientContext(req));
  return created(res, plan, { location: `${req.baseUrl}/plans/${plan.id}` });
};

exports.updatePlan = async (req, res) => {
  const result = await plans.update(
    req.user,
    req.valid.params.id,
    req.valid.body,
    clientContext(req),
  );
  return result?.approvalRequired ? accepted(res, result) : ok(res, result);
};

exports.archivePlan = async (req, res) =>
  ok(
    res,
    await plans.archive(req.user, req.valid.params.id, clientContext(req)),
  );

exports.restorePlan = async (req, res) =>
  ok(
    res,
    await plans.restore(req.user, req.valid.params.id, clientContext(req)),
  );

exports.deletePlan = async (req, res) => {
  await plans.remove(req.user, req.valid.params.id, clientContext(req));
  return noContent(res);
};
