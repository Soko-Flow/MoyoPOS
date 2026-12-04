const { getPrisma } = require("../../../lib/database");
const { AppError } = require("../../../errors");
const { recordEvent } = require("../../security/security.service");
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
  timezone: true,
  contactEmail: true,
  contactPhone: true,
  status: true,
  createdAt: true,
  updatedAt: true,
};

async function createCompany(userId, input, context) {
  const company = await getPrisma().$transaction(async (tx) => {
    const owner = await tx.role.findUnique({
      where: { key: COMPANY_ROLES.OWNER },
      select: { id: true },
    });
    if (!owner) {
      throw new AppError("The owner role is missing. Run the migrations.", {
        code: "ROLE_MISSING",
      });
    }

    return tx.company.create({
      data: {
        ...input,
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
  });

  await recordEvent("company_created", {
    userId,
    context,
    target: { type: "company", id: company.id },
    metadata: { businessType: company.businessType, country: company.country },
  });

  return {
    ...company,
    role: COMPANY_ROLES.OWNER,
    permissions: permissionsFor(COMPANY_ROLES.OWNER),
  };
}

async function listCompanies(userId) {
  const rows = await getPrisma().companyMember.findMany({
    where: { userId, status: "ACTIVE" },
    orderBy: { company: { name: "asc" } },
    select: {
      role: { select: { key: true } },
      company: {
        select: { id: true, name: true, businessType: true, status: true },
      },
    },
  });
  return rows.map(({ company, role }) => ({ ...company, role: role.key }));
}

async function getCompany(company) {
  const row = await getPrisma().company.findUnique({
    where: { id: company.id },
    select: companySelect,
  });
  return { ...row, role: company.role, permissions: company.permissions };
}

module.exports = { createCompany, listCompanies, getCompany };
