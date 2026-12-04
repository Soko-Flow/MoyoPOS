const { getPrisma } = require("../../lib/database");
const logger = require("../../lib/logger").child({ module: "admin.campaigns" });
const {
  BadRequestError,
  ConflictError,
  NotFoundError,
} = require("../../errors");
const marketingMailer = require("../../lib/marketingMailer");
const { renderMarketingEmail } = require("../../emails/marketing");
const campaigns = require("../marketing/campaign.service");
const marketingConfig = require("../marketing/marketing.config");
const { unsubscribeUrl } = require("../marketing/marketing.tokens");
const { recordEvent } = require("../security/security.service");
const { approvalStep, consume } = require("./admin.approvals");

const SEND = "admin.campaign.send";
const OPEN = ["DRAFT", "SCHEDULED"];

const summarySelect = {
  id: true,
  name: true,
  subject: true,
  status: true,
  scheduledAt: true,
  startedAt: true,
  sentAt: true,
  cancelledAt: true,
  createdAt: true,
  updatedAt: true,
  createdBy: { select: { id: true, name: true, email: true } },
};

const eventFor = (admin, campaignId, context) => ({
  userId: admin.id,
  actorUserId: admin.id,
  context,
  target: { type: "campaign", id: campaignId },
});

async function findCampaign(id) {
  const campaign = await getPrisma().marketingCampaign.findUnique({
    where: { id },
    select: { ...summarySelect, preheader: true, bodyMarkdown: true },
  });
  if (!campaign) throw new NotFoundError("Campaign not found");
  return campaign;
}

async function list({ page, limit, search, status, sort }) {
  const prisma = getPrisma();
  const where = {
    status,
    ...(search && {
      OR: [
        { name: { contains: search, mode: "insensitive" } },
        { subject: { contains: search, mode: "insensitive" } },
      ],
    }),
  };
  const [items, total] = await prisma.$transaction([
    prisma.marketingCampaign.findMany({
      where,
      orderBy: sort.map(({ field, direction }) => ({ [field]: direction })),
      skip: (page - 1) * limit,
      take: limit,
      select: summarySelect,
    }),
    prisma.marketingCampaign.count({ where }),
  ]);
  return { items, total };
}

async function get(id) {
  const campaign = await findCampaign(id);
  const open = OPEN.includes(campaign.status);
  return {
    ...campaign,
    audienceSize: open ? await campaigns.audienceSize() : null,
    stats: open ? null : await campaigns.campaignStats(id),
  };
}

async function create(admin, body) {
  const { id } = await getPrisma().marketingCampaign.create({
    data: { ...body, createdById: admin.id },
    select: { id: true },
  });
  return await get(id);
}

async function update(id, body) {
  const updated = await getPrisma().marketingCampaign.updateMany({
    where: { id, status: "DRAFT" },
    data: body,
  });
  if (updated.count === 0) {
    await findCampaign(id);
    throw new ConflictError("Only a draft campaign can be edited");
  }
  return await get(id);
}

async function remove(id) {
  const deleted = await getPrisma().marketingCampaign.deleteMany({
    where: { id, status: "DRAFT" },
  });
  if (deleted.count === 0) {
    await findCampaign(id);
    throw new ConflictError("Only a draft campaign can be deleted");
  }
}

async function preview(admin, id) {
  const campaign = await findCampaign(id);
  return renderMarketingEmail({
    subject: campaign.subject,
    preheader: campaign.preheader,
    bodyMarkdown: campaign.bodyMarkdown,
    unsubscribeUrl: unsubscribeUrl(admin.id),
  });
}

async function sendTest(admin, id) {
  marketingConfig.ensureSending();
  const [message, { email }] = await Promise.all([
    preview(admin, id),
    getPrisma().user.findUniqueOrThrow({
      where: { id: admin.id },
      select: { email: true },
    }),
  ]);
  await marketingMailer.sendMarketingMail({
    to: email,
    unsubscribeUrl: unsubscribeUrl(admin.id),
    ...message,
    subject: `[Test] ${message.subject}`,
  });
  return { sentTo: email };
}

async function send(admin, id, body, context) {
  marketingConfig.ensureSending();
  const campaign = await findCampaign(id);
  if (!OPEN.includes(campaign.status))
    throw new ConflictError("Only a draft or scheduled campaign can be sent");

  const scheduledAt = body.scheduledAt ?? null;
  if (scheduledAt && scheduledAt.getTime() <= Date.now())
    throw new BadRequestError("Pick a time in the future");
  const recipients = await campaigns.audienceSize();
  const payload = {
    campaignId: id,
    updatedAt: campaign.updatedAt.toISOString(),
    scheduledAt: scheduledAt?.toISOString() ?? null,
  };
  const pending = await approvalStep(
    admin,
    body,
    SEND,
    payload,
    {
      title: scheduledAt ? "Schedule campaign" : "Send campaign",
      campaign: campaign.name,
      subject: campaign.subject,
      recipients,
      scheduledAt: payload.scheduledAt,
    },
    context,
  );
  if (pending) return pending;

  await getPrisma().$transaction(async (tx) => {
    await consume(admin, body.approvalId, SEND, payload, context)(tx);
    const options = { tx, updatedAt: campaign.updatedAt };
    if (scheduledAt) await campaigns.scheduleCampaign(id, scheduledAt, options);
    else await campaigns.startCampaign(id, options);
    await recordEvent(
      "admin_campaign_sent",
      {
        ...eventFor(admin, id, context),
        metadata: { scheduled: Boolean(scheduledAt), recipients },
      },
      tx,
    );
  });
  if (!scheduledAt) await campaigns.queueStart(id);

  logger.info(
    { adminId: admin.id, campaignId: id, scheduled: Boolean(scheduledAt) },
    "Campaign sent by admin",
  );
  return await get(id);
}

async function unschedule(admin, id, context) {
  await campaigns.unscheduleCampaign(id);
  await recordEvent("admin_campaign_unscheduled", eventFor(admin, id, context));
  return await get(id);
}

async function cancel(admin, id, context) {
  const { skipped } = await campaigns.cancelCampaign(id);
  await recordEvent("admin_campaign_cancelled", {
    ...eventFor(admin, id, context),
    metadata: { skipped },
  });
  logger.info(
    { adminId: admin.id, campaignId: id, skipped },
    "Campaign cancelled",
  );
  return await get(id);
}

module.exports = {
  list,
  get,
  create,
  update,
  remove,
  preview,
  sendTest,
  send,
  unschedule,
  cancel,
};
