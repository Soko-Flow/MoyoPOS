const { getPrisma } = require("../../../lib/database");
const geocoder = require("../../../lib/geocoder");
const { AppError } = require("../../../errors");
const { isUniqueViolation } = require("../../../lib/prismaErrors");
const { diff, writeAudit } = require("../../audit/audit.service");
const limits = require("../../subscriptions/services/limits.service");

const establishmentSelect = {
  id: true,
  name: true,
  type: true,
  city: true,
  address: true,
  phone: true,
  latitude: true,
  longitude: true,
  geoPrecision: true,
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

/** Coordinates for an address, as establishment columns (null when not found). */
async function locate({ address, city, country }) {
  const found = await geocoder.geocode({ address, city, country });
  return {
    latitude: found?.latitude ?? null,
    longitude: found?.longitude ?? null,
    geoPrecision: found?.precision ?? null,
  };
}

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
  const company = await prisma.company.findUnique({
    where: { id: companyId },
    select: { city: true, country: true },
  });
  const city = input.city ?? company.city;
  // The lookup runs before the transaction, so no transaction waits on it.
  const coordinates = await locate({
    address: input.address,
    city,
    country: company.country,
  });

  try {
    return await prisma.$transaction(async (tx) => {
      await limits.ensureCanAdd(tx, companyId, "establishments");
      const created = await tx.establishment.create({
        data: { ...input, city, ...coordinates, companyId },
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

  // Look the address up again only when the city or the address changes.
  let coordinates = {};
  if (input.city !== undefined || input.address !== undefined) {
    const current = await prisma.establishment.findFirst({
      where: { id: establishmentId, companyId },
      select: {
        city: true,
        address: true,
        company: { select: { country: true } },
      },
    });
    if (!current) throw notFound();
    const city = input.city !== undefined ? input.city : current.city;
    const address =
      input.address !== undefined ? input.address : current.address;
    if (city !== current.city || address !== current.address) {
      coordinates = await locate({
        address,
        city,
        country: current.company.country,
      });
    }
  }

  try {
    return await prisma.$transaction(async (tx) => {
      const before = await tx.establishment.findFirst({
        where: { id: establishmentId, companyId },
        select: establishmentSelect,
      });
      if (!before) throw notFound();
      if (input.isActive === true && !before.isActive)
        await limits.ensureCanAdd(tx, companyId, "establishments");

      const after = await tx.establishment.update({
        where: { id: establishmentId },
        data: { ...input, ...coordinates },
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
  establishmentSelect,
  locate,
  listEstablishments,
  getEstablishment,
  createEstablishment,
  updateEstablishment,
};
