const { getPrisma } = require("../../../lib/database");
const { AppError } = require("../../../errors");
const { isUniqueViolation } = require("../../../lib/prismaErrors");
const { diff, writeAudit } = require("../../audit/audit.service");

const establishmentSelect = {
  id: true,
  name: true,
  type: true,
  city: true,
  address: true,
  phone: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
};

const notFound = () =>
  new AppError("Establishment not found", {
    statusCode: 404,
    code: "ESTABLISHMENT_NOT_FOUND",
  });

const nameTaken = () =>
  new AppError("An establishment with this name already exists", {
    statusCode: 409,
    code: "ESTABLISHMENT_EXISTS",
  });

async function listEstablishments(companyId, { active }) {
  return await getPrisma().establishment.findMany({
    where: {
      companyId,
      ...(active !== undefined && {
        isActive: active,
      }),
    },
    orderBy: { name: "asc" },
    select: establishmentSelect,
  });
}

async function getEstablishment(companyId, establishmentId) {
  const row = await getPrisma().establishment.findFirst({
    where: { id: establishmentId, companyId },
    select: establishmentSelect,
  });
  if (!row) throw notFound();
  return row;
}

async function createEstablishment(companyId, userId, input, context) {
  const prisma = getPrisma();
  try {
    return await prisma.$transaction(async (tx) => {
      const company = await tx.company.findUnique({
        where: { id: companyId },
        select: { city: true },
      });
      const created = await tx.establishment.create({
        data: { ...input, city: input.city ?? company.city, companyId },
        select: establishmentSelect,
      });
      await writeAudit(
        tx,
        {
          companyId,
          actorUserId: userId,
          action: "establishment.created",
          targetId: created.id,
          changes: diff(null, {
            name: created.name,
            type: created.type,
            city: created.city,
          }),
        },
        context,
      );
      return created;
    });
  } catch (err) {
    if (isUniqueViolation(err, "name")) throw nameTaken();
    throw err;
  }
}

async function updateEstablishment(
  companyId,
  establishmentId,
  userId,
  input,
  context,
) {
  const prisma = getPrisma();
  try {
    await prisma.$transaction(async (tx) => {
      const before = await tx.establishment.findFirst({
        where: { id: establishmentId, companyId },
        select: establishmentSelect,
      });
      if (!before) throw notFound();

      const after = await tx.establishment.update({
        where: { id: establishmentId },
        data: input,
        select: establishmentSelect,
      });

      const changes = diff(before, input);

      if (Object.keys(changes).length) {
        await writeAudit(
          tx,
          {
            companyId,
            actorUserId: userId,
            action: "establishment.updated",
            targetId: establishmentId,
            changes,
          },
          context,
        );
      }
      return after;
    });
  } catch (err) {
    if (isUniqueViolation(err, "name")) throw nameTaken();
    throw err;
  }
}

module.exports = {
  listEstablishments,
  getEstablishment,
  createEstablishment,
  updateEstablishment,
};
