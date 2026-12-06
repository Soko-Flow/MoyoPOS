const { createHash, randomBytes } = require("node:crypto");
const Sentry = require("@sentry/node");
const env = require("../../../config/env");
const { getPrisma } = require("../../../lib/database");
const logger = require("../../../lib/logger").child({ module: "invitations" });
const { AppError } = require("../../../errors");
const { isUniqueViolation } = require("../../../lib/prismaErrors");
const { enqueue } = require("../../../queues");
const JOB_NAMES = require("../../../queues/jobNames");
const { hashPassword } = require("../../auth/utils/password");
const { formatTime } = require("../../auth/services/session.service");
const { recordEvent } = require("../../security/security.service");
const { writeAudit } = require("../../audit/audit.service");
const limits = require("../../subscriptions/services/limits.service");
const {
  ensureCanManage,
  findBusinessRole,
  resolveEstablishments,
} = require("./members.service");

const DAY_MS = 24 * 60 * 60 * 1000;
const RESEND_COOLDOWN_MS = 60 * 1000;

const hashToken = (token) => createHash("sha256").update(token).digest("hex");

function newToken() {
  const token = randomBytes(32).toString("base64url");
  return {
    token,
    tokenHash: hashToken(token),
    expiresAt: new Date(Date.now() + env.COMPANY_INVITATION_TTL_DAYS * DAY_MS),
  };
}

const inviteUrl = (token) => `${env.SITE_URL}/invite/#${token}`;

const invalid = () =>
  new AppError("This invitation is invalid or has expired", {
    statusCode: 404,
    code: "INVITATION_INVALID",
  });

const invitationNotFound = () =>
  new AppError("Invitation not found", {
    statusCode: 404,
    code: "INVITATION_NOT_FOUND",
  });

const memberExists = () =>
  new AppError("This person is already a member of the business", {
    statusCode: 409,
    code: "MEMBER_EXISTS",
  });

const invitationSelect = {
  id: true,
  email: true,
  allEstablishments: true,
  establishmentIds: true,
  status: true,
  sendCount: true,
  sentAt: true,
  expiresAt: true,
  createdAt: true,
  role: { select: { key: true, name: true } },
  invitedBy: { select: { id: true, name: true } },
};

async function toInvitations(db, companyId, rows) {
  const ids = [...new Set(rows.flatMap((r) => r.establishmentIds))];
  const places = ids.length
    ? await db.establishment.findMany({
        where: { companyId, id: { in: ids } },
        select: { id: true, name: true },
      })
    : [];
  const byId = new Map(places.map((p) => [p.id, p]));
  const now = Date.now();

  return rows.map((row) => ({
    id: row.id,
    email: row.email,
    role: row.role.key,
    allEstablishments: row.allEstablishments,
    establishments: row.allEstablishments
      ? []
      : row.establishmentIds
          .map((id) => byId.get(id))
          .filter(Boolean)
          .sort((a, b) => a.name.localeCompare(b.name)),
    invitedBy: row.invitedBy,
    sendCount: row.sendCount,
    sentAt: row.sentAt,
    expiresAt: row.expiresAt,
    expired: row.expiresAt.getTime() <= now,
    createdAt: row.createdAt,
  }));
}

async function queueInvitationEmail({
  email,
  company,
  inviter,
  role,
  token,
  expiresAt,
}) {
  try {
    await enqueue(
      "email",
      JOB_NAMES.EMAIL.SEND,
      {
        template: "company-invitation",
        to: email,
        variables: {
          company,
          inviter,
          role,
          url: inviteUrl(token),
          expires: formatTime(expiresAt),
        },
      },
      { removeOnComplete: true, removeOnFail: true },
    );
  } catch (err) {
    logger.error({ err }, "Could not queue the invitation email");
    Sentry.captureException(err);
    return false;
  }
  return true;
}

async function listInvitations(companyId) {
  const prisma = getPrisma();
  const rows = await prisma.companyInvitation.findMany({
    where: { companyId, status: "PENDING" },
    orderBy: [{ sentAt: "desc" }, { id: "asc" }],
    select: invitationSelect,
  });
  return await toInvitations(prisma, companyId, rows);
}

async function createInvitation(company, actorUserId, input, context) {
  ensureCanManage(company.role, input.role);
  const prisma = getPrisma();
  const { token, tokenHash, expiresAt } = newToken();

  const result = await prisma.$transaction(async (tx) => {
    const role = await findBusinessRole(tx, input.role);
    const establishments = input.allEstablishments
      ? []
      : await resolveEstablishments(tx, company.id, input.establishmentIds);

    const member = await tx.companyMember.findFirst({
      where: { companyId: company.id, user: { email: input.email } },
      select: { id: true },
    });
    if (member) throw memberExists();

    const pending = await tx.companyInvitation.findFirst({
      where: { companyId: company.id, email: input.email, status: "PENDING" },
      select: { id: true, expiresAt: true },
    });
    // A new or expired invitation takes a seat on the plan again.
    if (!pending || pending.expiresAt <= new Date()) {
      const count = await tx.companyInvitation.count({
        where: {
          companyId: company.id,
          status: "PENDING",
          expiresAt: { gt: new Date() },
        },
      });
      if (count >= env.COMPANY_MAX_PENDING_INVITATIONS) {
        throw new AppError(
          "This business has too many pending invitations. Cancel some first.",
          { statusCode: 409, code: "INVITATION_LIMIT" },
        );
      }
      await limits.ensureCanAdd(tx, company.id, "members");
    }

    const data = {
      roleId: role.id,
      allEstablishments: input.allEstablishments,
      establishmentIds: establishments.map((e) => e.id),
      tokenHash,
      expiresAt,
      sentAt: new Date(),
      invitedById: actorUserId,
    };
    const invitation = pending
      ? await tx.companyInvitation.update({
          where: { id: pending.id },
          data: { ...data, sendCount: { increment: 1 } },
          select: invitationSelect,
        })
      : await tx.companyInvitation.create({
          data: { ...data, companyId: company.id, email: input.email },
          select: invitationSelect,
        });

    await writeAudit(
      tx,
      {
        companyId: company.id,
        actorUserId,
        action: "member.invited",
        targetId: invitation.id,
        changes: {
          email: { from: null, to: input.email },
          role: { from: null, to: input.role },
          establishments: {
            from: null,
            to: input.allEstablishments
              ? "ALL"
              : establishments.map((e) => e.name).join(", "),
          },
        },
      },
      context,
    );

    const names = await tx.company.findUnique({
      where: { id: company.id },
      select: { name: true },
    });
    const [view] = await toInvitations(tx, company.id, [invitation]);
    return { view, companyName: names.name, roleName: invitation.role.name };
  });

  const sent = await queueInvitationEmail({
    email: input.email,
    company: result.companyName,
    inviter: result.view.invitedBy?.name ?? "Someone",
    role: result.roleName,
    token,
    expiresAt,
  });
  return { ...result.view, emailQueued: sent };
}

async function resendInvitation(company, actorUserId, invitationId, context) {
  const prisma = getPrisma();
  const { token, tokenHash, expiresAt } = newToken();

  const result = await prisma.$transaction(async (tx) => {
    const current = await tx.companyInvitation.findFirst({
      where: { id: invitationId, companyId: company.id, status: "PENDING" },
      select: { ...invitationSelect, company: { select: { name: true } } },
    });
    if (!current) throw invitationNotFound();
    ensureCanManage(company.role, current.role.key);

    const wait = current.sentAt.getTime() + RESEND_COOLDOWN_MS - Date.now();
    if (wait > 0) {
      throw new AppError("The invitation was just sent. Try again soon.", {
        statusCode: 429,
        code: "INVITATION_RECENTLY_SENT",
        details: { retryAfterSeconds: Math.ceil(wait / 1000) },
      });
    }
    // An expired invitation no longer counts, so sending it again takes a seat.
    if (current.expiresAt <= new Date())
      await limits.ensureCanAdd(tx, company.id, "members");

    const invitation = await tx.companyInvitation.update({
      where: { id: invitationId },
      data: {
        tokenHash,
        expiresAt,
        sentAt: new Date(),
        sendCount: { increment: 1 },
        invitedById: actorUserId,
      },
      select: invitationSelect,
    });
    await writeAudit(
      tx,
      {
        companyId: company.id,
        actorUserId,
        action: "member.invitation_resent",
        targetId: invitationId,
        changes: { email: { from: null, to: current.email } },
      },
      context,
    );
    const [view] = await toInvitations(tx, company.id, [invitation]);
    return {
      view,
      companyName: current.company.name,
      roleName: invitation.role.name,
    };
  });

  const sent = await queueInvitationEmail({
    email: result.view.email,
    company: result.companyName,
    inviter: result.view.invitedBy?.name ?? "Someone",
    role: result.roleName,
    token,
    expiresAt,
  });
  return { ...result.view, emailQueued: sent };
}

async function cancelInvitation(company, actorUserId, invitationId, context) {
  await getPrisma().$transaction(async (tx) => {
    const current = await tx.companyInvitation.findFirst({
      where: { id: invitationId, companyId: company.id, status: "PENDING" },
      select: { email: true, role: { select: { key: true } } },
    });
    if (!current) throw invitationNotFound();
    ensureCanManage(company.role, current.role.key);

    await tx.companyInvitation.update({
      where: { id: invitationId },
      data: { status: "CANCELLED" },
    });
    await writeAudit(
      tx,
      {
        companyId: company.id,
        actorUserId,
        action: "member.invitation_cancelled",
        targetId: invitationId,
        changes: { email: { from: current.email, to: null } },
      },
      context,
    );
  });
}

async function findValid(db, token) {
  const invitation = await db.companyInvitation.findUnique({
    where: { tokenHash: hashToken(token) },
    select: {
      ...invitationSelect,
      companyId: true,
      roleId: true,
      company: {
        select: {
          id: true,
          name: true,
          businessType: true,
          city: true,
          status: true,
        },
      },
    },
  });
  if (
    !invitation ||
    invitation.status !== "PENDING" ||
    invitation.expiresAt.getTime() <= Date.now() ||
    invitation.company.status !== "ACTIVE"
  ) {
    throw invalid();
  }
  return invitation;
}

async function lookupInvitation(token) {
  const prisma = getPrisma();
  const invitation = await findValid(prisma, token);
  const user = await prisma.user.findUnique({
    where: { email: invitation.email },
    select: { status: true },
  });
  const [view] = await toInvitations(prisma, invitation.companyId, [
    invitation,
  ]);
  return {
    email: invitation.email,
    company: {
      name: invitation.company.name,
      businessType: invitation.company.businessType,
      city: invitation.company.city,
    },
    role: invitation.role.key,
    allEstablishments: view.allEstablishments,
    establishments: view.establishments.map((e) => e.name),
    invitedBy: invitation.invitedBy?.name ?? null,
    expiresAt: invitation.expiresAt,
    account: user && user.status !== "PENDING_EMAIL" ? "EXISTING" : "NEW",
  };
}

async function declineInvitation(token, context) {
  await getPrisma().$transaction(async (tx) => {
    const invitation = await findValid(tx, token);
    const declined = await tx.companyInvitation.updateMany({
      where: {
        id: invitation.id,
        status: "PENDING",
        expiresAt: { gt: new Date() },
      },
      data: { status: "DECLINED" },
    });
    if (declined.count === 0) throw invalid();

    await writeAudit(
      tx,
      {
        companyId: invitation.companyId,
        actorUserId: null,
        action: "member.invitation_declined",
        targetId: invitation.id,
        changes: { email: { from: invitation.email, to: null } },
      },
      context,
    );
  });
}

async function joinIn(tx, invitation, userId, { pinHash, phone }, context) {
  const claimed = await tx.companyInvitation.updateMany({
    where: {
      id: invitation.id,
      status: "PENDING",
      expiresAt: { gt: new Date() },
    },
    data: {
      status: "ACCEPTED",
      acceptedAt: new Date(),
      acceptedUserId: userId,
    },
  });
  if (claimed.count === 0) throw invalid();
  await limits.ensureCanJoinCompany(tx, userId);

  const places = invitation.allEstablishments
    ? []
    : await tx.establishment.findMany({
        where: {
          companyId: invitation.companyId,
          id: { in: invitation.establishmentIds },
        },
        select: { id: true },
      });

  const now = new Date();
  const member = await tx.companyMember.create({
    data: {
      companyId: invitation.companyId,
      userId,
      roleId: invitation.roleId,
      status: "ACTIVE",
      allEstablishments: invitation.allEstablishments,
      phone: phone ?? null,
      pinHash,
      pinUpdatedAt: pinHash ? now : null,
      joinedAt: now,
      establishments: {
        create: places.map((p) => ({ establishmentId: p.id })),
      },
    },
    select: { id: true },
  });
  await writeAudit(
    tx,
    {
      companyId: invitation.companyId,
      actorUserId: userId,
      action: "member.joined",
      targetId: member.id,
      changes: { role: { from: null, to: invitation.role.key } },
    },
    context,
  );
  return member;
}

const accountExists = () =>
  new AppError("You already have a Moyo account. Sign in to accept.", {
    statusCode: 409,
    code: "ACCOUNT_EXISTS",
  });

async function acceptWithNewAccount(token, input, context) {
  const prisma = getPrisma();
  await findValid(prisma, token);
  const [passwordHash, pinHash] = await Promise.all([
    hashPassword(input.password),
    input.pin ? hashPassword(input.pin) : null,
  ]);

  let result;
  try {
    result = await prisma.$transaction(async (tx) => {
      const invitation = await findValid(tx, token);
      const existing = await tx.user.findUnique({
        where: { email: invitation.email },
        select: { id: true, status: true },
      });
      if (existing && existing.status !== "PENDING_EMAIL") {
        throw accountExists();
      }

      const now = new Date();
      const userData = {
        name: input.name,
        passwordHash,
        status: "ACTIVE",
        emailVerifiedAt: now,
      };
      const user = existing
        ? await tx.user.update({
            where: { id: existing.id },
            data: userData,
            select: { id: true },
          })
        : await tx.user.create({
            data: { ...userData, email: invitation.email },
            select: { id: true },
          });
      if (existing) {
        await tx.emailChallenge.deleteMany({ where: { userId: user.id } });
      }

      await joinIn(
        tx,
        invitation,
        user.id,
        { pinHash, phone: input.phone },
        context,
      );
      return { userId: user.id, created: !existing, invitation };
    });
  } catch (err) {
    if (isUniqueViolation(err, "email")) throw accountExists();
    throw err;
  }

  const { userId, invitation } = result;
  await recordEvent(result.created ? "user_created" : "user_email_verified", {
    userId,
    context,
    ...(result.created && { metadata: { method: "INVITATION" } }),
  });
  await recordEvent("company_member_joined", {
    userId,
    context,
    target: { type: "company", id: invitation.companyId },
    metadata: { role: invitation.role.key },
  });
  return {
    email: invitation.email,
    company: { id: invitation.company.id, name: invitation.company.name },
  };
}

async function acceptWithAccount(token, userId, input, context) {
  const prisma = getPrisma();
  await findValid(prisma, token);
  const pinHash = input.pin ? await hashPassword(input.pin) : null;

  let invitation;
  try {
    invitation = await prisma.$transaction(async (tx) => {
      const found = await findValid(tx, token);
      const user = await tx.user.findUnique({
        where: { id: userId },
        select: { email: true },
      });
      if (user?.email !== found.email) {
        throw new AppError(
          "This invitation was sent to another email address. Sign in with that one.",
          { statusCode: 403, code: "INVITATION_EMAIL_MISMATCH" },
        );
      }
      await joinIn(tx, found, userId, { pinHash, phone: input.phone }, context);
      return found;
    });
  } catch (err) {
    if (isUniqueViolation(err, "userId")) throw memberExists();
    throw err;
  }

  await recordEvent("company_member_joined", {
    userId,
    context,
    target: { type: "company", id: invitation.companyId },
    metadata: { role: invitation.role.key },
  });
  return {
    id: invitation.company.id,
    name: invitation.company.name,
    businessType: invitation.company.businessType,
    status: invitation.company.status,
    role: invitation.role.key,
  };
}

module.exports = {
  hashToken,
  inviteUrl,
  listInvitations,
  createInvitation,
  resendInvitation,
  cancelInvitation,
  lookupInvitation,
  declineInvitation,
  acceptWithNewAccount,
  acceptWithAccount,
};
