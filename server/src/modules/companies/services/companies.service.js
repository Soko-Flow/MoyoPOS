const { getPrisma } = require("../../../lib/database");
const { AppError, ValidationError } = require("../../../errors");
const { timezonesFor } = require("../../../utils/countries");
const { recordEvent } = require("../../security/security.service");
const { diff, writeAudit } = require("../../audit/audit.service");
const { locate } = require("./establishments.service");
const subscriptions = require("../../subscriptions/services/subscriptions.service");
const limits = require("../../subscriptions/services/limits.service");
const {
  COMPANY_ROLES,
  permissionsFor,
} = require("../validation/company.roles");

const companySelect = {
  id: true,
  name: true,
  businessType: true,
  country: true,
  city: true,
  address: true,
  currency: true,
  secondaryCurrencies: true,
  timezone: true,
  contactEmail: true,
  contactPhone: true,
  status: true,
  createdAt: true,
  updatedAt: true,
};

const withAccess = (row, company) => ({
  ...row,
  role: company.role,
  permissions: company.permissions,
});

async function createCompany(userId, input, context) {
  // Most businesses have one place: create it with the business, so the
  // till and the plans (which count establishments) have one from the start.
  // The address lookup runs before the transaction.
  const { planKey, ...fields } = input;
  const coordinates = await locate({
    address: fields.address,
    city: fields.city,
    country: fields.country,
  });

  const company = await getPrisma().$transaction(async (tx) => {
    await limits.ensureCanJoinCompany(tx, userId);
    const owner = await tx.role.findUnique({
      where: { key: COMPANY_ROLES.OWNER },
      select: { id: true },
    });
    if (!owner) {
      throw new AppError("The owner role is missing. Run the migrations.", {
        code: "ROLE_MISSING",
      });
    }

    const created = await tx.company.create({
      data: {
        ...fields,
        createdById: userId,
        members: {
          create: {
            userId,
            roleId: owner.id,
            status: "ACTIVE",
            joinedAt: new Date(),
          },
        },
      },
      select: companySelect,
    });

    // Without a plan the owner picks one next (POST …/subscription), and the
    // business stays closed to changes until then.
    if (planKey) {
      await subscriptions.startForNewCompany(
        tx,
        created.id,
        planKey,
        userId,
        context,
      );
      if (fields.secondaryCurrencies?.length)
        await limits.ensureFeature(tx, created.id, "secondaryCurrencies");
    }

    await writeAudit(
      tx,
      {
        companyId: created.id,
        actorUserId: userId,
        action: "company.created",
        targetId: created.id,
      },
      context,
    );

    const establishment = await tx.establishment.create({
      data: {
        companyId: created.id,
        name: created.name,
        type: created.businessType,
        city: created.city,
        address: created.address,
        phone: created.contactPhone,
        ...coordinates,
      },
      select: { id: true, name: true, type: true, city: true },
    });
    await writeAudit(
      tx,
      {
        companyId: created.id,
        actorUserId: userId,
        action: "establishment.created",
        targetId: establishment.id,
        changes: diff(null, {
          name: establishment.name,
          type: establishment.type,
          city: establishment.city,
        }),
      },
      context,
    );
    return created;
  });

  await recordEvent("company_created", {
    userId,
    context,
    target: { type: "company", id: company.id },
    metadata: { businessType: company.businessType, country: company.country },
  });

  return withAccess(company, {
    role: COMPANY_ROLES.OWNER,
    permissions: permissionsFor(COMPANY_ROLES.OWNER),
  });
}

async function listCompanies(userId) {
  const rows = await getPrisma().companyMember.findMany({
    where: { userId, status: "ACTIVE" },
    orderBy: { company: { name: "asc" } },
    select: {
      role: { select: { key: true } },
      company: {
        select: {
          id: true,
          name: true,
          businessType: true,
          status: true,
          subscription: {
            select: {
              status: true,
              currentPeriodEnd: true,
              cancelAtPeriodEnd: true,
            },
          },
        },
      },
    },
  });
  const now = new Date();
  return rows.map(({ company: { subscription, ...company }, role }) => ({
    ...company,
    role: role.key,
    billing: subscriptions.billingSummary(subscription, now),
  }));
}

async function getCompany(company) {
  const row = await getPrisma().company.findUnique({
    where: { id: company.id },
    select: companySelect,
  });
  return withAccess(row, company);
}

async function updateCompany(company, userId, input, context) {
  const updated = await getPrisma().$transaction(async (tx) => {
    const before = await tx.company.findUnique({
      where: { id: company.id },
      select: companySelect,
    });

    if (input.timezone !== undefined) {
      const timezones = timezonesFor(before.country);
      if (!timezones.includes(input.timezone)) {
        throw new ValidationError("Invalid request data", [
          {
            path: "body.timezone",
            message: `Use one of: ${timezones.join(", ")}`,
          },
        ]);
      }
    }

    const after = await tx.company.update({
      where: { id: company.id },
      data: input,
      select: companySelect,
    });

    const changes = diff(before, input);
    if (Object.keys(changes).length) {
      await writeAudit(
        tx,
        {
          companyId: company.id,
          actorUserId: userId,
          action: "company.updated",
          targetId: company.id,
          changes,
        },
        context,
      );
    }
    return after;
  });

  return withAccess(updated, company);
}

module.exports = { createCompany, listCompanies, getCompany, updateCompany };
