const Sentry = require("@sentry/node");
const env = require("../../config/env");
const { getPrisma } = require("../../lib/database");
const { AppError, NotFoundError } = require("../../errors");
const logger = require("../../lib/logger").child({ module: "notifications" });
const hub = require("./notification.hub");
const {
  TYPES,
  CATEGORIES,
  VISIBLE_CATEGORIES,
} = require("./notification.types");

const DAY_MS = 24 * 60 * 60 * 1000;
const TITLE_MAX = 120;
const BODY_MAX = 500;
const REPLAY_LIMIT = 100;
const TOAST_REPLAY_MS = 2 * 60 * 1000;

function pickData(fields, data) {
  const picked = {};
  for (const field of fields) {
    if (data?.[field] !== undefined) picked[field] = data[field];
  }
  return picked;
}

function buildRow(type, { userId, data } = {}) {
  const spec = TYPES[type];
  if (!spec) throw new Error(`Unknown notification type "${type}"`);

  const picked = pickData(spec.fields, data);
  const { title, body, link = null } = spec.render(picked);
  return {
    userId,
    type,
    category: spec.category,
    priority: spec.priority,
    title: title.slice(0, TITLE_MAX),
    body: body.slice(0, BODY_MAX),
    link,
    data: Object.keys(picked).length ? picked : undefined,
  };
}

const toView = (row) => ({
  id: row.id,
  seq: String(row.seq),
  type: row.type,
  category: row.category,
  priority: row.priority,
  title: row.title,
  body: row.body,
  link: row.link,
  data: row.data ?? {},
  readAt: row.readAt,
  createdAt: row.createdAt,
});

async function channelEnabled(db, userId, category, channel) {
  const spec = CATEGORIES[category];
  if (spec.locked.includes(channel)) return true;
  if (!spec.channels.includes(channel)) return false;
  const pref = await db.notificationPreference.findUnique({
    where: { userId_category_channel: { userId, category, channel } },
    select: { enabled: true },
  });
  return pref?.enabled ?? spec.defaults[channel];
}

async function safePublish(userId, event, data) {
  try {
    await hub.publish(userId, event, data);
  } catch (err) {
    logger.error({ err, userId, event }, "Could not publish notification");
  }
}

async function dispatch(rows) {
  const prisma = getPrisma();
  for (const row of rows) {
    try {
      const desktop = await channelEnabled(
        prisma,
        row.userId,
        row.category,
        "DESKTOP",
      );
      await hub.publish(row.userId, "notification", {
        ...toView(row),
        desktop,
      });
    } catch (err) {
      logger.error({ err, notificationId: row.id }, "Could not dispatch");
      Sentry.captureException(err);
    }
  }
}

async function notify(type, details, db) {
  if (db)
    return await db.notification.create({ data: buildRow(type, details) });

  try {
    const data = buildRow(type, details);
    if (!env.DATABASE_URL) return null;
    const row = await getPrisma().notification.create({ data });
    await dispatch([row]);
    return row;
  } catch (err) {
    logger.error(
      { err, type, userId: details?.userId },
      "Could not create notification",
    );
    Sentry.captureException(err);
    return null;
  }
}

async function list(userId, { page, limit, unread, category }) {
  const prisma = getPrisma();
  const where = {
    userId,
    category,
    ...(unread === true && { readAt: null }),
    ...(unread === false && { readAt: { not: null } }),
  };
  const [rows, total] = await prisma.$transaction([
    prisma.notification.findMany({
      where,
      orderBy: { seq: "desc" },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.notification.count({ where }),
  ]);
  return { items: rows.map(toView), total };
}

async function unreadCount(userId) {
  return await getPrisma().notification.count({
    where: { userId, readAt: null },
  });
}

async function markRead(userId, id) {
  const prisma = getPrisma();
  const now = new Date();
  const { count } = await prisma.notification.updateMany({
    where: { id, userId, readAt: null },
    data: { readAt: now },
  });
  if (count === 0) {
    const existing = await prisma.notification.findFirst({
      where: { id, userId },
      select: { readAt: true },
    });
    if (!existing) throw new NotFoundError("Notification not found");
    return { id, readAt: existing.readAt };
  }
  await safePublish(userId, "read", { ids: [id] });
  return { id, readAt: now };
}

async function markAllRead(userId) {
  const { count } = await getPrisma().notification.updateMany({
    where: { userId, readAt: null },
    data: { readAt: new Date() },
  });
  if (count > 0) await safePublish(userId, "read", { all: true });
  return { updated: count };
}

async function remove(userId, id) {
  const { count } = await getPrisma().notification.deleteMany({
    where: { id, userId },
  });
  if (count === 0) throw new NotFoundError("Notification not found");
  await safePublish(userId, "removed", { id });
}

async function getPreferences(userId) {
  const rows = await getPrisma().notificationPreference.findMany({
    where: { userId },
    select: { category: true, channel: true, enabled: true },
  });
  const stored = new Map(
    rows.map((row) => [`${row.category}:${row.channel}`, row.enabled]),
  );

  return VISIBLE_CATEGORIES.map((category) => {
    const spec = CATEGORIES[category];
    return {
      category,
      channels: spec.channels.map((channel) => {
        const locked = spec.locked.includes(channel);
        return {
          channel,
          enabled:
            locked ||
            (stored.get(`${category}:${channel}`) ?? spec.defaults[channel]),
          locked,
        };
      }),
    };
  });
}

async function setPreferences(userId, changes) {
  for (const { category, channel, enabled } of changes) {
    const spec = CATEGORIES[category];
    if (!spec.channels.includes(channel)) {
      throw new AppError("This channel isn't available for this category", {
        statusCode: 400,
        code: "NOTIFICATION_CHANNEL_UNAVAILABLE",
        details: { category, channel },
      });
    }
    if (spec.locked.includes(channel) && !enabled) {
      throw new AppError("This channel can't be turned off", {
        statusCode: 400,
        code: "NOTIFICATION_CHANNEL_REQUIRED",
        details: { category, channel },
      });
    }
  }

  const prisma = getPrisma();
  const writable = changes.filter(
    ({ category, channel }) => !CATEGORIES[category].locked.includes(channel),
  );
  await prisma.$transaction(
    writable.map(({ category, channel, enabled }) =>
      prisma.notificationPreference.upsert({
        where: { userId_category_channel: { userId, category, channel } },
        create: { userId, category, channel, enabled },
        update: { enabled },
      }),
    ),
  );
  return await getPreferences(userId);
}

async function streamSnapshot(userId, lastEventId) {
  const prisma = getPrisma();
  const count = await unreadCount(userId);
  if (!lastEventId) return { unreadCount: count, truncated: false, missed: [] };

  const rows = await prisma.notification.findMany({
    where: { userId, seq: { gt: BigInt(lastEventId) } },
    orderBy: { seq: "asc" },
    take: REPLAY_LIMIT + 1,
  });

  const recentSince = Date.now() - TOAST_REPLAY_MS;
  const desktopByCategory = new Map();
  const missed = [];
  for (const row of rows.slice(0, REPLAY_LIMIT)) {
    if (!desktopByCategory.has(row.category)) {
      desktopByCategory.set(
        row.category,
        await channelEnabled(prisma, userId, row.category, "DESKTOP"),
      );
    }
    const desktop =
      row.createdAt.getTime() >= recentSince &&
      desktopByCategory.get(row.category);
    missed.push({ ...toView(row), desktop });
  }
  return {
    unreadCount: count,
    truncated: rows.length > REPLAY_LIMIT,
    missed,
  };
}

async function deleteOld(now = new Date()) {
  const readCutoff = new Date(
    now.getTime() - env.NOTIFICATION_RETENTION_DAYS * DAY_MS,
  );
  const unreadCutoff = new Date(
    now.getTime() - env.NOTIFICATION_UNREAD_RETENTION_DAYS * DAY_MS,
  );
  const { count } = await getPrisma().notification.deleteMany({
    where: {
      OR: [
        { readAt: { not: null }, createdAt: { lt: readCutoff } },
        { createdAt: { lt: unreadCutoff } },
      ],
    },
  });
  return count;
}

module.exports = {
  buildRow,
  notify,
  dispatch,
  list,
  unreadCount,
  markRead,
  markAllRead,
  remove,
  getPreferences,
  setPreferences,
  streamSnapshot,
  deleteOld,
};
