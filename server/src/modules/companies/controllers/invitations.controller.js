const { ok, created, noContent } = require("../../../utils/response");
const clientContext = require("../../../utils/clientContext");
const invitationsService = require("../services/invitations.service");

exports.lookup = async (req, res) =>
  ok(res, await invitationsService.lookupInvitation(req.valid.body.token));

exports.accept = async (req, res) => {
  const { token, ...input } = req.valid.body;
  return created(
    res,
    await invitationsService.acceptWithNewAccount(
      token,
      input,
      clientContext(req),
    ),
  );
};

exports.join = async (req, res) => {
  const { token, ...input } = req.valid.body;
  return created(
    res,
    await invitationsService.acceptWithAccount(
      token,
      req.user.id,
      input,
      clientContext(req),
    ),
  );
};

exports.decline = async (req, res) => {
  await invitationsService.declineInvitation(
    req.valid.body.token,
    clientContext(req),
  );
  return noContent(res);
};
