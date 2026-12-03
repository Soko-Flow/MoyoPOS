const { getPrisma } = require("../../lib/database");
const logger = require("../../lib/logger").child({ module: "admin" });
const { AppError, ConflictError, NotFoundError } = require("../../errors");
const { revokeSessions } = require("../auth/services/session.service");
const mfaService = require("../auth/services/mfa.service");
const accountService = require("../auth/services/account.service");
const approvalService = require("../auth/services/approval.service");
const { recordEvent } = require("../security/security.service");
const { ensureNotLastAdmin } = require("./admin.roles");

const ACTIONS = Object.freeze({
  ROLE: "admin.user.role",
  MFA_RESET: "admin.user.mfa_reset",
  DELETE: "admin.user.delete",
});

const userSelect = {
  id: true,
  name: true,
  email: true,
  status: true,
  emailVerifiedAt: true,
  createdAt: true,
  role: { select: { key: true } },
};

const toUser = ({ role, ...user }) => ({ ...user, role: role?.key ?? null });

function notSelf(admin, userId) {
  if (admin.id === userId) {
    throw new AppError("Use your own account settings for this", {
      statusCode: 400,
      code: "CANNOT_TARGET_SELF",
    });
  }
}

async function findUser(db, id) {
  const user = await db.user.findUnique({ where: { id }, select: userSelect });
  if (!user) throw new NotFoundError("User not found");
  return user;
}

const eventFor = (admin, userId, context) => ({
  userId,
  actorUserId: admin.id,
  context,
  target: { type: "user", id: userId },
});

async function approvalStep(admin, body, action, payload, summary, context) {
  if (body.approvalId) return null;
  const approval = await approvalService.requestApproval(
    { userId: admin.id, sessionId: admin.sessionId, action, payload, summary },
    context,
  );
  return { approvalRequired: true, approval };
}

const consume = (admin, approvalId, action, payload, context) => (tx) =>
  approvalService.consumeApproval(
    tx,
    {
      approvalId,
      userId: admin.id,
      sessionId: admin.sessionId,
      action,
      payload,
    },
    context,
  );

async function listUsers({ page, limit, search, status, role, sort }) {
  const prisma = getPrisma();
  const where = {
    status,
    ...(role && { role: { key: role } }),
    ...(search && {
      OR: [
        { email: { contains: search, mode: "insensitive" } },
        { name: { contains: search, mode: "insensitive" } },
      ],
    }),
  };

  const [users, total] = await prisma.$transaction([
    prisma.user.findMany({
      where,
      orderBy: sort.map(({ field, direction }) => ({ [field]: direction })),
      skip: (page - 1) * limit,
      take: limit,
      select: userSelect,
    }),
    prisma.user.count({ where }),
  ]);
  return { items: users.map(toUser), total };
}

async function getUser(id) {
  const user = await getPrisma().user.findUnique({
    where: { id },
    select: {
      ...userSelect,
      updatedAt: true,
      passwordHash: true,
      oauthAccounts: { select: { provider: true, createdAt: true } },
      mfaMethods: {
        where: { verifiedAt: { not: null }, disabledAt: null },
        select: { type: true, verifiedAt: true },
      },
      passkeys: {
        select: {
          id: true,
          deviceName: true,
          createdAt: true,
          lastUsedAt: true,
        },
      },
      _count: { select: { recoveryCodes: { where: { usedAt: null } } } },
      sessions: {
        where: { revokedAt: null, expiresAt: { gt: new Date() } },
        orderBy: { lastSeenAt: "desc" },
        select: {
          id: true,
          authMethod: true,
          deviceName: true,
          ipAddress: true,
          country: true,
          city: true,
          createdAt: true,
          lastSeenAt: true,
        },
      },
    },
  });
  if (!user) throw new NotFoundError("User not found");

  const { passwordHash, _count, oauthAccounts, mfaMethods, ...rest } = user;
  return {
    ...toUser(rest),
    hasPassword: Boolean(passwordHash),
    linkedAccounts: oauthAccounts,
    mfa: {
      enabled: mfaMethods.length > 0,
      methods: mfaMethods,
      recoveryCodesRemaining: _count.recoveryCodes,
    },
  };
}

async function suspendUser(admin, userId, { reason }, context) {
  notSelf(admin, userId);
  const result = await getPrisma().$transaction(async (tx) => {
    const user = await findUser(tx, userId);
    if (user.status === "SUSPENDED") {
      throw new ConflictError("This account is already suspended");
    }
    await ensureNotLastAdmin(tx, userId);
    const updated = await tx.user.update({
      where: { id: userId },
      data: { status: "SUSPENDED" },
      select: userSelect,
    });
    const revoked = await revokeSessions(tx, { userId }, "ADMIN_SUSPENDED");
    return { user: toUser(updated), revokedSessions: revoked };
  });

  await recordEvent("user_suspended", {
    ...eventFor(admin, userId, context),
    metadata: { reason, revokedSessions: result.revokedSessions },
  });
  logger.info({ adminId: admin.id, userId }, "User suspended");
  return result;
}

async function reactivateUser(admin, userId, context) {
  notSelf(admin, userId);
  const prisma = getPrisma();
  const user = await findUser(prisma, userId);
  if (user.status !== "SUSPENDED") {
    throw new ConflictError("This account isn't suspended");
  }

  const updated = await prisma.user.update({
    where: { id: userId },
    data: { status: user.emailVerifiedAt ? "ACTIVE" : "PENDING_EMAIL" },
    select: userSelect,
  });
  await recordEvent("user_reactivated", eventFor(admin, userId, context));
  logger.info({ adminId: admin.id, userId }, "User reactivated");
  return toUser(updated);
}

async function revokeUserSessions(admin, userId, context) {
  notSelf(admin, userId);
  const prisma = getPrisma();
  await findUser(prisma, userId);
  const revoked = await revokeSessions(prisma, { userId }, "ADMIN_REVOKED");
  await recordEvent("session_revoked", {
    ...eventFor(admin, userId, context),
    metadata: { reason: "ADMIN_REVOKED", count: revoked },
  });
  return { revoked };
}

async function resetUserMfa(admin, userId, body, context) {
  notSelf(admin, userId);
  const user = await findUser(getPrisma(), userId);
  const status = await mfaService.getStatus(userId);
  if (!status.enabled) {
    throw new AppError("Two-factor sign-in is already off for this user", {
      statusCode: 400,
      code: "MFA_NOT_ENABLED",
    });
  }

  const payload = { userId };
  const pending = await approvalStep(
    admin,
    body,
    ACTIONS.MFA_RESET,
    payload,
    { title: "Turn off two-factor sign-in", user: user.email },
    context,
  );
  if (pending) return pending;

  await getPrisma().$transaction(async (tx) => {
    await consume(
      admin,
      body.approvalId,
      ACTIONS.MFA_RESET,
      payload,
      context,
    )(tx);
    await mfaService.resetAllMethods(tx, userId);
  });

  await recordEvent("authn_mfa_reset", {
    ...eventFor(admin, userId, context),
    metadata: { reason: body.reason },
  });
  await mfaService.notifyChange(userId, "reset-by-admin", {});
  logger.info({ adminId: admin.id, userId }, "2FA reset by admin");
  return { mfaEnabled: false };
}

async function setUserRole(admin, userId, body, context) {
  notSelf(admin, userId);
  const user = await findUser(getPrisma(), userId);
  const from = user.role?.key ?? null;
  const to = body.role;
  if (from === to) throw new ConflictError("The user already has this role");

  const payload = { userId, role: to };
  const pending = await approvalStep(
    admin,
    body,
    ACTIONS.ROLE,
    payload,
    { title: "Change role", user: user.email, from, to },
    context,
  );
  if (pending) return pending;

  const updated = await getPrisma().$transaction(async (tx) => {
    await consume(admin, body.approvalId, ACTIONS.ROLE, payload, context)(tx);
    if (from) await ensureNotLastAdmin(tx, userId);
    const role = to
      ? await tx.role.findUnique({ where: { key: to }, select: { id: true } })
      : null;
    if (to && !role) throw new NotFoundError("Role not found");

    const result = await tx.user.update({
      where: { id: userId },
      data: { roleId: role?.id ?? null },
      select: userSelect,
    });
    await recordEvent(
      "authz_change",
      { ...eventFor(admin, userId, context), metadata: { from, to } },
      tx,
    );
    return result;
  });

  logger.info({ adminId: admin.id, userId, from, to }, "User role changed");
  return toUser(updated);
}

async function deleteUser(admin, userId, body, context) {
  notSelf(admin, userId);
  const user = await findUser(getPrisma(), userId);

  const payload = { userId };
  const pending = await approvalStep(
    admin,
    body,
    ACTIONS.DELETE,
    payload,
    { title: "Delete account", user: user.email },
    context,
  );
  if (pending) return pending;

  return await accountService.deleteAccount(
    userId,
    {
      by: "ADMIN",
      actorUserId: admin.id,
      reason: body.reason,
      inTransaction: consume(
        admin,
        body.approvalId,
        ACTIONS.DELETE,
        payload,
        context,
      ),
    },
    context,
  );
}

module.exports = {
  ACTIONS,
  listUsers,
  getUser,
  suspendUser,
  reactivateUser,
  revokeUserSessions,
  resetUserMfa,
  setUserRole,
  deleteUser,
};
