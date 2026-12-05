const { z } = require("zod");
const logger = require("../lib/logger").child({ module: "jobs.announcement" });
const { getPrisma } = require("../lib/database");
const JOB_NAMES = require("../queues/jobNames");
const { parsePayload } = require("../queues/processor");
const notifications = require("../modules/notifications/notification.service");

const BATCH = 500;
const payload = z.object({ announcementId: z.string().uuid() }).strict();

const audienceWhere = ({ audience, createdById }) =>
  audience === "SELF" ? { id: createdById } : { status: "ACTIVE" };

async function finish(prisma, announcementId) {
  await prisma.announcement.updateMany({
    where: { id: announcementId, status: "SENDING" },
    data: { status: "SENT", completedAt: new Date() },
  });
}

async function sendAnnouncement(job) {
  const { announcementId } = parsePayload(payload, job);
  const prisma = getPrisma();

  for (;;) {
    const announcement = await prisma.announcement.findUnique({
      where: { id: announcementId },
    });
    if (announcement?.status !== "SENDING")
      return { announcementId, stopped: announcement?.status ?? "MISSING" };

    if (announcement.audience === "SELF" && !announcement.createdById) {
      await finish(prisma, announcementId);
      return { announcementId, recipients: announcement.recipients };
    }

    const users = await prisma.user.findMany({
      where: {
        AND: [
          audienceWhere(announcement),
          ...(announcement.cursor ? [{ id: { gt: announcement.cursor } }] : []),
        ],
      },
      select: { id: true },
      orderBy: { id: "asc" },
      take: BATCH,
    });
    if (users.length === 0) {
      await finish(prisma, announcementId);
      logger.info(
        { jobId: job.id, announcementId, recipients: announcement.recipients },
        "Announcement sent",
      );
      return { announcementId, recipients: announcement.recipients };
    }

    const { title, body, link } = announcement;
    const rows = await prisma.$transaction(async (tx) => {
      const moved = await tx.announcement.updateMany({
        where: {
          id: announcementId,
          status: "SENDING",
          cursor: announcement.cursor,
        },
        data: {
          cursor: users.at(-1).id,
          recipients: { increment: users.length },
        },
      });
      if (moved.count === 0) return null;
      return await tx.notification.createManyAndReturn({
        data: users.map(({ id }) =>
          notifications.buildRow("system.announcement", {
            userId: id,
            data: { announcementId, title, body, link },
          }),
        ),
      });
    });
    if (rows === null) return { announcementId, stopped: "CONCURRENT" };

    await notifications.dispatch(rows);
    await job.updateProgress({
      recipients: announcement.recipients + users.length,
    });
  }
}

module.exports = {
  handlers: {
    [JOB_NAMES.NOTIFICATIONS.ANNOUNCE]: sendAnnouncement,
  },
};
