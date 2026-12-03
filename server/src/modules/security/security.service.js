const { createHmac } = require("node:crypto");
const Sentry = require("@sentry/node");
const env = require("../../config/env");
const { getPrisma } = require("../../lib/database");
const { lookupIp } = require("../../lib/geoip");
const requestContext = require("../../lib/requestContext");
const logger = require("../../lib/logger").child({
  module: "security",
  security: true,
});
const config = require("../auth/auth.config");
const { EVENTS, VISIBLE_EVENTS } = require("./security.events");

const DAY_MS = 24 * 60 * 60 * 1000;
const LOG_LEVEL = { INFO: "info", WARN: "warn", CRITICAL: "error" };

const hashSubject = (value) =>
  createHmac("sha256", config.otpPepper())
    .update(`subject:${String(value).trim().toLowerCase()}`)
    .digest("hex");

function pickMetadata(fields, metadata) {
  if (!metadata) return undefined;
  const picked = {};
  for (const field of fields) {
    if (metadata[field] !== undefined) picked[field] = metadata[field];
  }
  return Object.keys(picked).length ? picked : undefined;
}

function buildRow(
  event,
  {
    userId,
    actorUserId,
    sessionId,
    device,
    subject,
    target,
    metadata,
    context = {},
  } = {},
) {
  const spec = EVENTS[event];
  if (!spec) throw new Error(`Unknown security event "${event}"`);

  const { country, city } = lookupIp(context.ip);
  return {
    event,
    level: spec.level,
    outcome: spec.outcome,
    userId: userId ?? null,
    actorUserId: actorUserId ?? null,
    sessionId: sessionId ?? context.sessionId ?? null,
    deviceId: device?.id ?? context.deviceId ?? null,
    deviceName: device?.name ?? context.deviceName ?? null,
    subjectHash: subject ? hashSubject(subject) : null,
    ipAddress: context.ip ?? null,
    userAgent: context.userAgent ?? null,
    country,
    city,
    requestId: requestContext.get()?.requestId ?? null,
    targetType: target?.type ?? null,
    targetId: target?.id ?? null,
    metadata: pickMetadata(spec.fields, metadata),
  };
}

const writeLog = (row) => logger[LOG_LEVEL[row.level]](row, row.event);

async function recordEvent(event, details, db) {
  if (db) {
    const row = buildRow(event, details);
    await db.securityEvent.create({ data: row });
    writeLog(row);
    return;
  }

  try {
    const row = buildRow(event, details);
    writeLog(row);
    if (!env.DATABASE_URL) return;
    await getPrisma().securityEvent.create({ data: row });
  } catch (err) {
    logger.error({ err, event }, "Could not record security event");
    Sentry.captureException(err);
  }
}

const formatLocation = ({ city, country }) =>
  [city, country].filter(Boolean).join(", ") || null;

async function listActivity(userId, currentSessionId, { page, limit }) {
  const prisma = getPrisma();
  const where = {
    userId,
    event: { in: VISIBLE_EVENTS },
    occurredAt: { gte: new Date(Date.now() - config.activityDays * DAY_MS) },
  };

  const [rows, total] = await prisma.$transaction([
    prisma.securityEvent.findMany({
      where,
      orderBy: [{ occurredAt: "desc" }, { seq: "desc" }],
      skip: (page - 1) * limit,
      take: limit,
      select: {
        id: true,
        event: true,
        level: true,
        outcome: true,
        sessionId: true,
        deviceName: true,
        ipAddress: true,
        country: true,
        city: true,
        metadata: true,
        occurredAt: true,
      },
    }),
    prisma.securityEvent.count({ where }),
  ]);

  const items = rows.map((row) => ({
    id: row.id,
    event: row.event,
    level: row.level,
    outcome: row.outcome,
    occurredAt: row.occurredAt,
    deviceName: row.deviceName,
    ipAddress: row.ipAddress,
    location: formatLocation(row),
    current: Boolean(row.sessionId) && row.sessionId === currentSessionId,
    details: row.metadata ?? {},
  }));
  return { items, total };
}

const FAILED_SIGN_IN = ["authn_login_fail", "authn_mfa_fail", "authn_mfa_lock"];

async function failuresSinceLastSuccess(userId) {
  if (!env.DATABASE_URL) return 0;
  try {
    const prisma = getPrisma();
    const dayAgo = new Date(Date.now() - DAY_MS);
    const last = await prisma.securityEvent.findFirst({
      where: {
        userId,
        event: "authn_login_success",
        occurredAt: { gt: dayAgo },
      },
      orderBy: { seq: "desc" },
      select: { occurredAt: true },
    });
    return await prisma.securityEvent.count({
      where: {
        userId,
        event: { in: FAILED_SIGN_IN },
        occurredAt: { gt: last?.occurredAt ?? dayAgo },
      },
    });
  } catch (err) {
    logger.error({ err, userId }, "Could not count failed sign-ins");
    return 0;
  }
}

async function listEvents(filters, { page, limit }) {
  const prisma = getPrisma();
  const where = {
    userId: filters.userId,
    actorUserId: filters.actorUserId,
    event: filters.event,
    level: filters.level,
    outcome: filters.outcome,
    occurredAt:
      filters.from || filters.to
        ? { gte: filters.from, lte: filters.to }
        : undefined,
  };

  const [rows, total] = await prisma.$transaction([
    prisma.securityEvent.findMany({
      where,
      orderBy: { seq: "desc" },
      skip: (page - 1) * limit,
      take: limit,
      omit: { prevHash: true },
    }),
    prisma.securityEvent.count({ where }),
  ]);

  const items = rows.map(({ seq, ...row }) => ({
    ...row,
    seq: seq.toString(),
    location: formatLocation(row),
  }));
  return { items, total };
}

async function verifyChain() {
  const [summary] = await getPrisma().$queryRaw`
    WITH checked AS (
      SELECT "seq", "hash", "prevHash",
        security_event_hash("prevHash", e) AS expected,
        lag("hash") OVER (ORDER BY "seq") AS previous
      FROM "security_events" e
    )
    SELECT
      count(*)::int AS total,
      count(*) FILTER (
        WHERE "hash" IS DISTINCT FROM expected
          OR (previous IS NOT NULL AND "prevHash" IS DISTINCT FROM previous)
      )::int AS broken,
      min("seq") FILTER (
        WHERE "hash" IS DISTINCT FROM expected
          OR (previous IS NOT NULL AND "prevHash" IS DISTINCT FROM previous)
      )::text AS "firstBrokenSeq",
      max("seq")::text AS "headSeq",
      (SELECT "hash" FROM "security_events" ORDER BY "seq" DESC LIMIT 1)
        AS "headHash"
    FROM checked`;

  return {
    valid: summary.broken === 0,
    total: summary.total,
    broken: summary.broken,
    firstBrokenSeq: summary.firstBrokenSeq,
    head: { seq: summary.headSeq, hash: summary.headHash },
    checkedAt: new Date().toISOString(),
  };
}

module.exports = {
  recordEvent,
  listActivity,
  listEvents,
  failuresSinceLastSuccess,
  verifyChain,
  hashSubject,
};
