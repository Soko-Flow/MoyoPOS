const {
  ok,
  created,
  accepted,
  noContent,
  paginated,
} = require("../../utils/response");
const clientContext = require("../../utils/clientContext");
const campaigns = require("./campaigns.service");
const announcements = require("./announcements.service");

const replyMaybeApproval = (res, result) =>
  result?.approvalRequired ? accepted(res, result) : ok(res, result);

const listed = (res, { page, limit }, { items, total }) =>
  paginated(res, items, { page, limit, total });

exports.listCampaigns = async (req, res) =>
  listed(res, req.valid.query, await campaigns.list(req.valid.query));

exports.getCampaign = async (req, res) =>
  ok(res, await campaigns.get(req.valid.params.id));

exports.createCampaign = async (req, res) => {
  const campaign = await campaigns.create(req.user, req.valid.body);
  return created(res, campaign, {
    location: `${req.baseUrl}/campaigns/${campaign.id}`,
  });
};

exports.updateCampaign = async (req, res) =>
  ok(res, await campaigns.update(req.valid.params.id, req.valid.body));

exports.deleteCampaign = async (req, res) => {
  await campaigns.remove(req.valid.params.id);
  return noContent(res);
};

exports.previewCampaign = async (req, res) =>
  ok(res, await campaigns.preview(req.user, req.valid.params.id));

exports.testCampaign = async (req, res) =>
  ok(res, await campaigns.sendTest(req.user, req.valid.params.id));

exports.sendCampaign = async (req, res) =>
  replyMaybeApproval(
    res,
    await campaigns.send(
      req.user,
      req.valid.params.id,
      req.valid.body,
      clientContext(req),
    ),
  );

exports.unscheduleCampaign = async (req, res) =>
  ok(
    res,
    await campaigns.unschedule(
      req.user,
      req.valid.params.id,
      clientContext(req),
    ),
  );

exports.cancelCampaign = async (req, res) =>
  ok(
    res,
    await campaigns.cancel(req.user, req.valid.params.id, clientContext(req)),
  );

exports.listAnnouncements = async (req, res) =>
  listed(res, req.valid.query, await announcements.list(req.valid.query));

exports.createAnnouncement = async (req, res) => {
  const announcement = await announcements.create(
    req.user,
    req.valid.body,
    clientContext(req),
  );
  return created(res, announcement);
};
