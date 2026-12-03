const { ok, accepted, paginated } = require("../../utils/response");
const clientContext = require("../../utils/clientContext");
const adminService = require("./admin.service");
const securityService = require("../security/security.service");

const replyMaybeApproval = (res, result) =>
  result?.approvalRequired ? accepted(res, result) : ok(res, result);

exports.listUsers = async (req, res) => {
  const { page, limit, ...filters } = req.valid.query;
  const { items, total } = await adminService.listUsers({
    page,
    limit,
    ...filters,
  });
  return paginated(res, items, { page, limit, total });
};

exports.getUser = async (req, res) =>
  ok(res, await adminService.getUser(req.valid.params.id));

exports.userEvents = async (req, res) => {
  const { page, limit } = req.valid.query;
  const { items, total } = await securityService.listEvents(
    { userId: req.valid.params.id },
    { page, limit },
  );
  return paginated(res, items, { page, limit, total });
};

exports.suspendUser = async (req, res) =>
  ok(
    res,
    await adminService.suspendUser(
      req.user,
      req.valid.params.id,
      req.valid.body,
      clientContext(req),
    ),
  );

exports.reactivateUser = async (req, res) =>
  ok(
    res,
    await adminService.reactivateUser(
      req.user,
      req.valid.params.id,
      clientContext(req),
    ),
  );

exports.revokeUserSessions = async (req, res) =>
  ok(
    res,
    await adminService.revokeUserSessions(
      req.user,
      req.valid.params.id,
      clientContext(req),
    ),
  );

exports.resetUserMfa = async (req, res) =>
  replyMaybeApproval(
    res,
    await adminService.resetUserMfa(
      req.user,
      req.valid.params.id,
      req.valid.body,
      clientContext(req),
    ),
  );

exports.setUserRole = async (req, res) =>
  replyMaybeApproval(
    res,
    await adminService.setUserRole(
      req.user,
      req.valid.params.id,
      req.valid.body,
      clientContext(req),
    ),
  );

exports.deleteUser = async (req, res) =>
  replyMaybeApproval(
    res,
    await adminService.deleteUser(
      req.user,
      req.valid.params.id,
      req.valid.body,
      clientContext(req),
    ),
  );

exports.securityEvents = async (req, res) => {
  const { page, limit, ...filters } = req.valid.query;
  const { items, total } = await securityService.listEvents(filters, {
    page,
    limit,
  });
  return paginated(res, items, { page, limit, total });
};

exports.verifySecurityEvents = async (req, res) =>
  ok(res, await securityService.verifyChain());
