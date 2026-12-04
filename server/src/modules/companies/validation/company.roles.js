const { AppError } = require("../../../errors");

const COMPANY_ROLES = Object.freeze({ OWNER: "OWNER" });

const PERMISSIONS = Object.freeze({
  COMPANY_VIEW: "company.view",
  COMPANY_SETTINGS: "company.settings",
  ESTABLISHMENTS_MANAGE: "establishments.manage",
  MEMBERS_MANAGE: "members.manage",
  AUDIT_VIEW: "audit.view",
});

const ALL_PERMISSIONS = Object.freeze(Object.values(PERMISSIONS));

const ROLE_PERMISSIONS = Object.freeze({
  [COMPANY_ROLES.OWNER]: ALL_PERMISSIONS,
});

const permissionsFor = (roleKey) => ROLE_PERMISSIONS[roleKey] ?? [];

async function ensureNotSoleOwner(db, userId) {
  const owned = await db.companyMember.findMany({
    where: { userId, status: "ACTIVE", role: { key: COMPANY_ROLES.OWNER } },
    select: { company: { select: { id: true, name: true } } },
  });

  const blocking = [];
  for (const { company } of owned) {
    const others = await db.companyMember.count({
      where: {
        companyId: company.id,
        userId: { not: userId },
        status: "ACTIVE",
        role: { key: COMPANY_ROLES.OWNER },
      },
    });
    if (others === 0) blocking.push(company);
  }

  if (blocking.length) {
    throw new AppError(
      "You're the only owner of a company. Delete it or hand it over first.",
      {
        statusCode: 409,
        code: "COMPANY_OWNER",
        details: { companies: blocking },
      },
    );
  }
}

module.exports = {
  COMPANY_ROLES,
  PERMISSIONS,
  permissionsFor,
  ensureNotSoleOwner,
};
