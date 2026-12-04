const { z } = require("zod");
const logger = require("../lib/logger").child({ module: "jobs.marketing" });
const { getPrisma } = require("../lib/database");
const queues = require("../queues");
const JOB_NAMES = require("../queues/jobNames");
const { parsePayload } = require("../queues/processor");
const marketingMailer = require("../lib/marketingMailer");
const { renderMarketingEmail } = require("../emails/marketing");
const marketing = require("../modules/marketing/marketing.service");
const campaigns = require("../modules/marketing/campaign.service");
const {
  hashEmail,
  unsubscribeUrl,
} = require("../modules/marketing/marketing.tokens");

const BATCH = 500;
const campaignPayload = z.object({ campaignId: z.string().uuid() }).strict();
const sendPayload = z.object({ deliveryId: z.string().uuid() }).strict();

const AUDIENCE = {
  status: "ACTIVE",
  emailVerifiedAt: { not: null },
  marketingConsent: { is: { status: "SUBSCRIBED" } },
};

const isLastAttempt = (job) =>
  (job.attemptsMade ?? 0) + 1 >= (job.opts?.attempts ?? 1);
const errorText = (err) => String(err?.message ?? err).slice(0, 300);

const settle = (id, from, data) =>
  getPrisma().marketingDelivery.updateMany({
    where: { id, status: from },
    data,
  });

async function done(campaignId, outcome) {
  await campaigns.finishIfDone(getPrisma(), campaignId);
  return { outcome };
}

async function startCampaign(job) {
  const { campaignId } = parsePayload(campaignPayload, job);
  const prisma = getPrisma();
  let cursor;
  let total = 0;

  for (;;) {
    const campaign = await prisma.marketingCampaign.findUnique({
      where: { id: campaignId },
      select: { status: true },
    });
    if (campaign?.status !== "SENDING")
      return { campaignId, stopped: campaign?.status ?? "MISSING", total };

    const users = await prisma.user.findMany({
      where: AUDIENCE,
      select: { id: true, email: true },
      orderBy: { id: "asc" },
      take: BATCH,
      ...(cursor && { cursor: { id: cursor }, skip: 1 }),
    });
    if (users.length === 0) break;
    cursor = users.at(-1).id;

    await prisma.marketingDelivery.createMany({
      data: users.map((user) => ({
        campaignId,
        userId: user.id,
        emailHash: hashEmail(user.email),
      })),
      skipDuplicates: true,
    });
    const queued = await prisma.marketingDelivery.findMany({
      where: {
        campaignId,
        userId: { in: users.map((u) => u.id) },
        status: "QUEUED",
      },
      select: { id: true },
    });
    if (queued.length)
      await queues.enqueueBulk(
        "marketing",
        queued.map(({ id }) => ({
          name: JOB_NAMES.MARKETING.SEND,
          data: { deliveryId: id },
          opts: { jobId: `send-${id}` },
        })),
      );

    total += users.length;
    await job.updateProgress({ total });
  }

  await prisma.marketingCampaign.updateMany({
    where: { id: campaignId, status: "SENDING" },
    data: { audienceReadyAt: new Date() },
  });
  await campaigns.finishIfDone(prisma, campaignId);
  logger.info({ jobId: job.id, campaignId, total }, "Campaign audience queued");
  return { campaignId, total };
}

function skipReason(campaign, user) {
  if (campaign.status === "CANCELLED") return "cancelled";
  if (campaign.status !== "SENDING") return "campaign not sending";
  if (!user) return "account deleted";
  if (user.status !== "ACTIVE" || !user.emailVerifiedAt)
    return "account inactive";
  if (user.marketingConsent?.status !== "SUBSCRIBED") return "unsubscribed";
  return null;
}

async function sendCampaignEmail(job) {
  const { deliveryId } = parsePayload(sendPayload, job);
  const delivery = await getPrisma().marketingDelivery.findUnique({
    where: { id: deliveryId },
    include: {
      campaign: {
        select: {
          id: true,
          status: true,
          subject: true,
          preheader: true,
          bodyMarkdown: true,
        },
      },
      user: {
        select: {
          id: true,
          email: true,
          status: true,
          emailVerifiedAt: true,
          marketingConsent: { select: { status: true } },
        },
      },
    },
  });
  if (!delivery) return { outcome: "missing" };
  const { campaign, user } = delivery;

  if (delivery.status === "SENDING") {
    await settle(deliveryId, "SENDING", {
      status: "FAILED",
      error: "Outcome unknown after an interrupted send",
    });
    return await done(campaign.id, "unknown");
  }
  if (delivery.status !== "QUEUED") return { outcome: delivery.status };

  const reason =
    skipReason(campaign, user) ??
    ((await marketing.isSuppressed(user.email)) ? "suppressed" : null);
  if (reason) {
    await settle(deliveryId, "QUEUED", { status: "SKIPPED", error: reason });
    return await done(campaign.id, reason);
  }

  let message;
  const link = unsubscribeUrl(user.id);
  try {
    message = renderMarketingEmail({
      subject: campaign.subject,
      preheader: campaign.preheader,
      bodyMarkdown: campaign.bodyMarkdown,
      unsubscribeUrl: link,
    });
  } catch (err) {
    if (isLastAttempt(job)) {
      await settle(deliveryId, "QUEUED", {
        status: "FAILED",
        error: errorText(err),
      });
      await done(campaign.id, "failed");
    }
    throw err;
  }

  const claimed = await settle(deliveryId, "QUEUED", { status: "SENDING" });
  if (claimed.count === 0) return { outcome: "claimed" };

  let sent;
  try {
    sent = await marketingMailer.sendMarketingMail({
      to: user.email,
      unsubscribeUrl: link,
      ...message,
    });
  } catch (err) {
    if (err.permanent || isLastAttempt(job)) {
      await settle(deliveryId, "SENDING", {
        status: "FAILED",
        error: errorText(err),
      });
      await done(campaign.id, "failed");
      if (err.permanent) return { outcome: "failed" };
      throw err;
    }
    await settle(deliveryId, "SENDING", { status: "QUEUED" });
    throw err;
  }

  await settle(deliveryId, "SENDING", {
    status: "SENT",
    sesMessageId: sent.sesMessageId,
    sentAt: new Date(),
    error: null,
  });
  return await done(campaign.id, "sent");
}

async function startDueCampaigns(job) {
  const result = await campaigns.startDueCampaigns(new Date());
  if (result.started || result.requeued)
    logger.info({ jobId: job.id, ...result }, "Scheduled campaigns started");
  return result;
}

module.exports = {
  handlers: {
    [JOB_NAMES.MARKETING.START_CAMPAIGN]: startCampaign,
    [JOB_NAMES.MARKETING.SEND]: sendCampaignEmail,
    [JOB_NAMES.MARKETING.START_DUE]: startDueCampaigns,
  },
};
