const { getPrisma } = require("../../lib/database");
const queues = require("../../queues");
const JOB_NAMES = require("../../queues/jobNames");
const {
  ConflictError,
  NotFoundError,
  BadRequestError,
} = require("../../errors");
const config = require("./marketing.config");

const STUCK_MS = 5 * 60 * 1000;
const DELIVERY_STATUSES = [
  "QUEUED",
  "SENDING",
  "SENT",
  "DELIVERED",
  "BOUNCED",
  "COMPLAINED",
  "SKIPPED",
  "FAILED",
];

const AUDIENCE = {
  status: "ACTIVE",
  emailVerifiedAt: { not: null },
  marketingConsent: { is: { status: "SUBSCRIBED" } },
};

const audienceSize = () => getPrisma().user.count({ where: AUDIENCE });

const queueStart = (campaignId) =>
  queues.enqueue(
    "marketing",
    JOB_NAMES.MARKETING.START_CAMPAIGN,
    { campaignId },
    { jobId: `campaign-start-${campaignId}`, removeOnFail: true },
  );

async function notChanged(campaignId, message, db = getPrisma()) {
  const exists = await db.marketingCampaign.count({
    where: { id: campaignId },
  });
  return exists
    ? new ConflictError(message)
    : new NotFoundError("Campaign not found");
}

const sendable = (campaignId, updatedAt) => ({
  id: campaignId,
  status: { in: ["DRAFT", "SCHEDULED"] },
  ...(updatedAt && { updatedAt }),
});

const due = (campaignId, now) => ({
  id: campaignId,
  status: "SCHEDULED",
  scheduledAt: { lte: now },
});

const CHANGED = "This campaign changed or was already sent";

async function startCampaign(campaignId, { tx, updatedAt, dueBy } = {}) {
  config.ensureSending();
  const db = tx ?? getPrisma();
  const started = await db.marketingCampaign.updateMany({
    where: dueBy ? due(campaignId, dueBy) : sendable(campaignId, updatedAt),
    data: { status: "SENDING", startedAt: new Date() },
  });
  if (started.count === 0)
    throw await notChanged(
      campaignId,
      updatedAt ? CHANGED : "Only a draft or scheduled campaign can be sent",
      db,
    );
  if (!tx) await queueStart(campaignId);
}

async function scheduleCampaign(
  campaignId,
  scheduledAt,
  { tx, updatedAt } = {},
) {
  if (!(scheduledAt instanceof Date) || scheduledAt.getTime() <= Date.now())
    throw new BadRequestError("Pick a time in the future");
  config.ensureSending();
  const db = tx ?? getPrisma();
  const scheduled = await db.marketingCampaign.updateMany({
    where: sendable(campaignId, updatedAt),
    data: { status: "SCHEDULED", scheduledAt },
  });
  if (scheduled.count === 0)
    throw await notChanged(
      campaignId,
      updatedAt
        ? CHANGED
        : "Only a draft or scheduled campaign can be scheduled",
      db,
    );
}

async function unscheduleCampaign(campaignId) {
  const unscheduled = await getPrisma().marketingCampaign.updateMany({
    where: { id: campaignId, status: "SCHEDULED" },
    data: { status: "DRAFT", scheduledAt: null },
  });
  if (unscheduled.count === 0)
    throw await notChanged(
      campaignId,
      "Only a scheduled campaign can be unscheduled",
    );
}

async function cancelCampaign(campaignId) {
  const prisma = getPrisma();
  const skipped = await prisma.$transaction(async (tx) => {
    const cancelled = await tx.marketingCampaign.updateMany({
      where: {
        id: campaignId,
        status: { in: ["DRAFT", "SCHEDULED", "SENDING"] },
      },
      data: { status: "CANCELLED", cancelledAt: new Date() },
    });
    if (cancelled.count === 0) return null;
    const { count } = await tx.marketingDelivery.updateMany({
      where: { campaignId, status: "QUEUED" },
      data: { status: "SKIPPED", error: "cancelled" },
    });
    return count;
  });
  if (skipped === null)
    throw await notChanged(
      campaignId,
      "This campaign can no longer be cancelled",
    );
  return { skipped };
}

async function finishIfDone(db, campaignId) {
  const campaign = await db.marketingCampaign.findUnique({
    where: { id: campaignId },
    select: { status: true, audienceReadyAt: true },
  });
  if (campaign?.status !== "SENDING" || !campaign.audienceReadyAt) return false;
  const pending = await db.marketingDelivery.count({
    where: { campaignId, status: { in: ["QUEUED", "SENDING"] } },
  });
  if (pending > 0) return false;
  const done = await db.marketingCampaign.updateMany({
    where: { id: campaignId, status: "SENDING" },
    data: { status: "SENT", sentAt: new Date() },
  });
  return done.count > 0;
}

async function startDueCampaigns(now = new Date()) {
  const prisma = getPrisma();
  const due = await prisma.marketingCampaign.findMany({
    where: { status: "SCHEDULED", scheduledAt: { lte: now } },
    select: { id: true },
  });
  let started = 0;
  for (const { id } of due) {
    try {
      await startCampaign(id, { dueBy: now });
      started += 1;
    } catch (err) {
      if (!(err instanceof ConflictError)) throw err;
    }
  }

  const stuck = await prisma.marketingCampaign.findMany({
    where: {
      status: "SENDING",
      audienceReadyAt: null,
      startedAt: { lt: new Date(now.getTime() - STUCK_MS) },
    },
    select: { id: true },
  });
  for (const { id } of stuck) await queueStart(id);

  return { started, requeued: stuck.length };
}

async function campaignStats(campaignId) {
  const rows = await getPrisma().marketingDelivery.groupBy({
    by: ["status"],
    where: { campaignId },
    _count: { _all: true },
  });
  return Object.fromEntries(
    DELIVERY_STATUSES.map((status) => [
      status,
      rows.find((row) => row.status === status)?._count._all ?? 0,
    ]),
  );
}

module.exports = {
  AUDIENCE,
  audienceSize,
  queueStart,
  startCampaign,
  scheduleCampaign,
  unscheduleCampaign,
  cancelCampaign,
  finishIfDone,
  startDueCampaigns,
  campaignStats,
};
