const { getPrisma } = require("../../lib/database");
const logger = require("../../lib/logger").child({
  module: "admin.announcements",
});
const queues = require("../../queues");
const JOB_NAMES = require("../../queues/jobNames");
const { recordEvent } = require("../security/security.service");

const select = {
  id: true,
  title: true,
  body: true,
  link: true,
  audience: true,
  status: true,
  recipients: true,
  createdAt: true,
  completedAt: true,
  createdBy: { select: { id: true, name: true, email: true } },
};

async function list({ page, limit }) {
  const prisma = getPrisma();
  const [items, total] = await prisma.$transaction([
    prisma.announcement.findMany({
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * limit,
      take: limit,
      select,
    }),
    prisma.announcement.count(),
  ]);
  return { items, total };
}

async function create(admin, body, context) {
  const prisma = getPrisma();
  const announcement = await prisma.announcement.create({
    data: { ...body, createdById: admin.id },
    select,
  });

  try {
    await queues.enqueue(
      "notifications",
      JOB_NAMES.NOTIFICATIONS.ANNOUNCE,
      { announcementId: announcement.id },
      { jobId: `announcement-${announcement.id}` },
    );
  } catch (err) {
    await prisma.announcement.delete({ where: { id: announcement.id } });
    throw err;
  }

  await recordEvent("admin_announcement_sent", {
    userId: admin.id,
    actorUserId: admin.id,
    context,
    target: { type: "announcement", id: announcement.id },
    metadata: { audience: announcement.audience },
  });
  logger.info(
    { adminId: admin.id, announcementId: announcement.id },
    "Announcement queued",
  );
  return announcement;
}

module.exports = { list, create };
