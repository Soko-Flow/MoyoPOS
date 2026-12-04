const { getPrisma } = require("../../lib/database");
const requestContext = require("../../lib/requestContext");
const { ACTIONS } = require("./audit.actions");

function diff(before, after) {
  const changes = {};
  for (const [field, to] of Object.entries(after)) {
    if (to === undefined) continue;
    const from = before?.[field] ?? null;
    if (from !== (to ?? null)) changes[field] = { from, to: to ?? null };
  }
  return changes;
}

async function writeAudit(
  tx,
  { companyId, actorUserId, action, targetId, changes },
  context = {},
) {
  const targetType = ACTIONS[action];
  if (!targetType) throw new Error(`Unknown audit action: ${action}`);

  await tx.auditLog.create({
    data: {
      companyId,
      actorUserId,
      action,
      targetType,
      targetId,
      changes: changes && Object.keys(changes).length ? changes : undefined,
      requestId: requestContext.get()?.requestId ?? null,
      ipAddress: context.ip ?? null,
      userAgent: context.userAgent ?? null,
    },
  });
}

/** `actorUserId` limits the list to one person's actions (their own activity). */
async function listAuditLogs(companyId, { page, limit, actorUserId }) {
  const prisma = getPrisma();
  const where = { companyId, ...(actorUserId && { actorUserId }) };
  const [rows, total] = await prisma.$transaction([
    prisma.auditLog.findMany({
      where,
      orderBy: [{ occurredAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * limit,
      take: limit,
      select: {
        id: true,
        action: true,
        targetType: true,
        targetId: true,
        changes: true,
        actorUserId: true,
        ipAddress: true,
        occurredAt: true,
      },
    }),
    prisma.auditLog.count({ where }),
  ]);

  const actorIds = [...new Set(rows.map((r) => r.actorUserId).filter(Boolean))];
  const actors = await prisma.user.findMany({
    where: { id: { in: actorIds } },
    select: { id: true, name: true },
  });
  const byId = new Map(actors.map((a) => [a.id, a]));

  const items = rows.map(({ actorUserId, ...row }) => ({
    ...row,
    actor: byId.get(actorUserId) ?? null,
  }));
  return { items, total };
}

module.exports = { diff, writeAudit, listAuditLogs };
