const {
  ok,
  created,
  noContent,
  paginated,
} = require("../../../utils/response");
const clientContext = require("../../../utils/clientContext");
const membersService = require("../services/members.service");
const invitationsService = require("../services/invitations.service");
const auditService = require("../../audit/audit.service");

exports.list = async (req, res) =>
  ok(res, await membersService.listMembers(req.company.id));

exports.update = async (req, res) =>
  ok(
    res,
    await membersService.updateMember(
      req.company,
      req.user.id,
      req.valid.params.memberId,
      req.valid.body,
      clientContext(req),
    ),
  );

exports.remove = async (req, res) => {
  await membersService.removeMember(
    req.company,
    req.user.id,
    req.valid.params.memberId,
    clientContext(req),
  );
  return noContent(res);
};

exports.listInvitations = async (req, res) =>
  ok(res, await invitationsService.listInvitations(req.company.id));

exports.invite = async (req, res) =>
  created(
    res,
    await invitationsService.createInvitation(
      req.company,
      req.user.id,
      req.valid.body,
      clientContext(req),
    ),
  );

exports.resendInvitation = async (req, res) =>
  ok(
    res,
    await invitationsService.resendInvitation(
      req.company,
      req.user.id,
      req.valid.params.invitationId,
      clientContext(req),
    ),
  );

exports.cancelInvitation = async (req, res) => {
  await invitationsService.cancelInvitation(
    req.company,
    req.user.id,
    req.valid.params.invitationId,
    clientContext(req),
  );
  return noContent(res);
};

exports.mine = async (req, res) =>
  ok(res, await membersService.getMyMembership(req.company.id, req.user.id));

exports.updateMine = async (req, res) =>
  ok(
    res,
    await membersService.updateMyMembership(
      req.company.id,
      req.user.id,
      req.valid.body,
      clientContext(req),
    ),
  );

exports.setMyPin = async (req, res) =>
  ok(
    res,
    await membersService.setMyPin(
      req.company.id,
      req.user.id,
      req.valid.body,
      clientContext(req),
    ),
  );

exports.myActivity = async (req, res) => {
  const { page, limit } = req.valid.query;
  const { items, total } = await auditService.listAuditLogs(req.company.id, {
    page,
    limit,
    actorUserId: req.user.id,
  });
  return paginated(res, items, { page, limit, total });
};
