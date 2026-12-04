const { getPrisma } = require("../../../lib/database");
const logger = require("../../../lib/logger").child({ module: "members" });
const { AppError, ValidationError } = require("../../../errors");
const { recordEvent } = require("../../security/security.service");
const { writeAudit } = require("../../audit/audit.service");
const { hashPassword } = require("../../auth/utils/password");
const { deleteAccount } = require("../../auth/services/account.service");
const { COMPANY_ROLES, canManageRole } = require("../validation/company.roles");

const memberSelect = {
  id: true,
  status: true,
  allEstablishments: true,
  phone: true,
  pinHash: true,
  joinedAt: true,
  createdAt: true,
  user: { select: { id: true, name: true, email: true } },
  role: { select: { key: true } },
  establishments: {
    select: { establishment: { select: { id: true, name: true } } },
    orderBy: { establishment: { name: "asc" } },
  },
};

const toMember = (row) => ({
  id: row.id,
  userId: row.user.id,
  name: row.user.name,
  email: row.user.email,
  phone: row.phone,
  role: row.role.key,
  status: row.status,
  allEstablishments: row.allEstablishments,
  establishments: row.allEstablishments
    ? []
    : row.establishments.map((e) => e.establishment),
  hasPin: Boolean(row.pinHash),
  joinedAt: row.joinedAt,
  createdAt: row.createdAt,
});

const memberNotFound = () =>
  new AppError("Member not found", {
    statusCode: 404,
    code: "MEMBER_NOT_FOUND",
  });

const roleNotAllowed = () =>
  new AppError("You can't give or change this role", {
    statusCode: 403,
    code: "ROLE_NOT_ALLOWED",
  });

function ensureCanManage(actorRole, targetRole) {
  if (!canManageRole(actorRole, targetRole)) throw roleNotAllowed();
}

async function findBusinessRole(db, key) {
  const role = await db.role.findUnique({
    where: { key },
    select: { id: true, key: true, type: true },
  });
  if (!role || role.type !== "BUSINESS") {
    throw new AppError("This role is missing. Run the migrations.", {
      code: "ROLE_MISSING",
    });
  }
  return role;
}

async function resolveEstablishments(db, companyId, ids) {
  const unique = [...new Set(ids)];
  if (!unique.length) return [];
  const rows = await db.establishment.findMany({
    where: { companyId, id: { in: unique } },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
  if (rows.length !== unique.length) {
    throw new AppError("One of these locations doesn't exist", {
      statusCode: 400,
      code: "ESTABLISHMENT_NOT_FOUND",
      details: [{ path: "body.establishmentIds", message: "Unknown location" }],
    });
  }
  return rows;
}

async function listMembers(companyId) {
  const rows = await getPrisma().companyMember.findMany({
    where: { companyId },
    orderBy: [{ user: { name: "asc" } }, { id: "asc" }],
    select: memberSelect,
  });
  return rows.map(toMember);
}

async function findManageable(db, company, actorUserId, memberId) {
  const member = await db.companyMember.findFirst({
    where: { id: memberId, companyId: company.id },
    select: memberSelect,
  });
  if (!member) throw memberNotFound();
  if (member.user.id === actorUserId) {
    throw new AppError("You can't change your own membership here", {
      statusCode: 400,
      code: "CANNOT_TARGET_SELF",
    });
  }
  ensureCanManage(company.role, member.role.key);
  return member;
}

async function updateMember(company, actorUserId, memberId, input, context) {
  const prisma = getPrisma();

  const result = await prisma.$transaction(async (tx) => {
    const before = await findManageable(tx, company, actorUserId, memberId);

    const data = {};
    const changes = {};

    if (input.role !== undefined && input.role !== before.role.key) {
      ensureCanManage(company.role, input.role);
      const role = await findBusinessRole(tx, input.role);
      data.roleId = role.id;
      changes.role = { from: before.role.key, to: input.role };
    }

    const allEstablishments =
      input.allEstablishments ?? before.allEstablishments;
    let establishments = null;
    if (input.establishmentIds !== undefined) {
      establishments = await resolveEstablishments(
        tx,
        company.id,
        input.establishmentIds,
      );
    }
    if (!allEstablishments) {
      const remaining =
        establishments ?? before.establishments.map((e) => e.establishment);
      if (!remaining.length) {
        throw new ValidationError("Invalid request data", [
          {
            path: "body.establishmentIds",
            message: "Choose at least one location",
          },
        ]);
      }
    }

    if (allEstablishments !== before.allEstablishments) {
      data.allEstablishments = allEstablishments;
    }
    const beforeIds = before.allEstablishments
      ? []
      : before.establishments.map((e) => e.establishment.id).sort();
    const afterIds = allEstablishments
      ? []
      : (establishments ?? before.establishments.map((e) => e.establishment))
          .map((e) => e.id)
          .sort();
    const locationsChanged =
      allEstablishments !== before.allEstablishments ||
      beforeIds.join() !== afterIds.join();

    if (locationsChanged) {
      const names = (list) =>
        list.length ? list.map((e) => e.name).join(", ") : null;
      changes.establishments = {
        from: before.allEstablishments
          ? "ALL"
          : names(before.establishments.map((e) => e.establishment)),
        to: allEstablishments
          ? "ALL"
          : names(
              establishments ??
                before.establishments.map((e) => e.establishment),
            ),
      };
      await tx.memberEstablishment.deleteMany({ where: { memberId } });
      if (!allEstablishments) {
        await tx.memberEstablishment.createMany({
          data: afterIds.map((establishmentId) => ({
            memberId,
            establishmentId,
          })),
        });
      }
    }

    if (!Object.keys(changes).length) {
      return { member: toMember(before), before, changes };
    }

    if (Object.keys(data).length) {
      await tx.companyMember.update({ where: { id: memberId }, data });
    }
    await writeAudit(
      tx,
      {
        companyId: company.id,
        actorUserId,
        action: "member.updated",
        targetId: memberId,
        changes,
      },
      context,
    );

    const after = await tx.companyMember.findUnique({
      where: { id: memberId },
      select: memberSelect,
    });
    return { member: toMember(after), before, changes };
  });

  if (result.changes.role) {
    await recordEvent("authz_change", {
      userId: result.before.user.id,
      actorUserId,
      context,
      target: { type: "company", id: company.id },
      metadata: result.changes.role,
    });
  }
  return result.member;
}

async function removeMember(company, actorUserId, memberId, context) {
  const prisma = getPrisma();

  const target = await findManageable(prisma, company, actorUserId, memberId);
  const userId = target.user.id;
  const [otherMemberships, user, companyRow] = await Promise.all([
    prisma.companyMember.count({
      where: { userId, companyId: { not: company.id } },
    }),
    prisma.user.findUnique({ where: { id: userId }, select: { roleId: true } }),
    prisma.company.findUnique({
      where: { id: company.id },
      select: { name: true },
    }),
  ]);
  const deleteUser = otherMemberships === 0 && !user?.roleId;

  async function removeIn(tx) {
    const member = await findManageable(tx, company, actorUserId, memberId);
    if (member.role.key === COMPANY_ROLES.OWNER) {
      const owners = await tx.companyMember.count({
        where: {
          companyId: company.id,
          status: "ACTIVE",
          role: { key: COMPANY_ROLES.OWNER },
        },
      });
      if (owners <= 1) {
        throw new AppError("A business needs at least one owner", {
          statusCode: 409,
          code: "LAST_OWNER",
        });
      }
    }
    await tx.companyMember.delete({ where: { id: memberId } });
    await writeAudit(
      tx,
      {
        companyId: company.id,
        actorUserId,
        action: "member.removed",
        targetId: memberId,
        changes: {
          name: { from: member.user.name, to: null },
          email: { from: member.user.email, to: null },
          role: { from: member.role.key, to: null },
        },
      },
      context,
    );
  }

  if (deleteUser) {
    await deleteAccount(
      userId,
      {
        by: "COMPANY",
        actorUserId,
        companyName: companyRow?.name,
        inTransaction: removeIn,
      },
      context,
    );
  } else {
    await prisma.$transaction(removeIn);
  }

  await recordEvent("company_member_removed", {
    userId,
    actorUserId,
    context,
    target: { type: "company", id: company.id },
    metadata: { role: target.role.key, accountDeleted: deleteUser },
  });
  logger.info(
    { companyId: company.id, memberId, accountDeleted: deleteUser },
    "Member removed",
  );
  return { accountDeleted: deleteUser };
}

// ---------------------------------------------------------------------------
// The signed-in member's own membership (the staff page on the website).
// ---------------------------------------------------------------------------

async function findMine(db, companyId, userId) {
  const row = await db.companyMember.findUnique({
    where: { companyId_userId: { companyId, userId } },
    select: { ...memberSelect, pinUpdatedAt: true },
  });
  // requireCompany already checked the membership; it may have just gone.
  if (!row) throw memberNotFound();
  return row;
}

const toMine = (row) => ({
  ...toMember(row),
  pinUpdatedAt: row.pinUpdatedAt,
});

async function getMyMembership(companyId, userId) {
  return toMine(await findMine(getPrisma(), companyId, userId));
}

/** Changes the member's own work phone. `phone: null` clears it. */
async function updateMyMembership(companyId, userId, { phone }, context) {
  return await getPrisma().$transaction(async (tx) => {
    const before = await findMine(tx, companyId, userId);
    if (before.phone === phone) return toMine(before);
    const after = await tx.companyMember.update({
      where: { id: before.id },
      data: { phone },
      select: { ...memberSelect, pinUpdatedAt: true },
    });
    await writeAudit(
      tx,
      {
        companyId,
        actorUserId: userId,
        action: "member.updated",
        targetId: before.id,
        changes: { phone: { from: before.phone, to: phone } },
      },
      context,
    );
    return toMine(after);
  });
}

/** Sets the PIN used on this business's shared PCs. Needs a recent sign-in. */
async function setMyPin(companyId, userId, { pin }, context) {
  const pinHash = await hashPassword(pin);
  return await getPrisma().$transaction(async (tx) => {
    const member = await findMine(tx, companyId, userId);
    const after = await tx.companyMember.update({
      where: { id: member.id },
      data: { pinHash, pinUpdatedAt: new Date() },
      select: { ...memberSelect, pinUpdatedAt: true },
    });
    await writeAudit(
      tx,
      {
        companyId,
        actorUserId: userId,
        action: "member.pin_changed",
        targetId: member.id,
      },
      context,
    );
    return toMine(after);
  });
}

module.exports = {
  getMyMembership,
  updateMyMembership,
  setMyPin,
  memberSelect,
  toMember,
  ensureCanManage,
  findBusinessRole,
  resolveEstablishments,
  listMembers,
  updateMember,
  removeMember,
};
