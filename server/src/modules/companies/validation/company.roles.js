const { AppError } = require("../../../errors");

const COMPANY_ROLES = Object.freeze({
  OWNER: "OWNER",
  MANAGER: "MANAGER",
  SUPERVISOR: "SUPERVISOR",
  CASHIER: "CASHIER",
  ATTENDANT: "ATTENDANT",
  STOCKIST: "STOCKIST",
  ACCOUNTANT: "ACCOUNTANT",
  RECEPTIONIST: "RECEPTIONIST",
  KITCHEN_STAFF: "KITCHEN_STAFF",
  AUDITOR: "AUDITOR",
});

const PERMISSIONS = Object.freeze({
  COMPANY_VIEW: "company.view",
  COMPANY_SETTINGS: "company.settings",
  ESTABLISHMENTS_MANAGE: "establishments.manage",
  MEMBERS_MANAGE: "members.manage",
  AUDIT_VIEW: "audit.view",
  PRODUCTS_VIEW: "products.view",
  PRODUCTS_MANAGE: "products.manage",
  STOCK_VIEW: "stock.view",
  STOCK_MANAGE: "stock.manage",
  STOCK_TRANSFER: "stock.transfer",
  SALES_CREATE: "sales.create",
  SALES_VIEW: "sales.view",
  SALES_VOID: "sales.void",
  SALES_REFUND: "sales.refund",
  TILLS_OPEN: "tills.open",
  TILLS_MANAGE: "tills.manage",
  ORDERS_CREATE: "orders.create",
  ORDERS_PREPARE: "orders.prepare",
  STAYS_MANAGE: "stays.manage",
  STAYS_CHARGE: "stays.charge",
  REPORTS_VIEW: "reports.view",
  PAYMENTS_VIEW: "payments.view",
  EXPORTS_CREATE: "exports.create",
  BILLING_MANAGE: "billing.manage",
});

const P = PERMISSIONS;
const ALL_PERMISSIONS = Object.freeze(Object.values(P));

const ROLE_PERMISSIONS = Object.freeze({
  [COMPANY_ROLES.OWNER]: ALL_PERMISSIONS,
  [COMPANY_ROLES.MANAGER]: ALL_PERMISSIONS.filter(
    (p) =>
      p !== P.COMPANY_SETTINGS &&
      p !== P.ESTABLISHMENTS_MANAGE &&
      p !== P.BILLING_MANAGE,
  ),
  [COMPANY_ROLES.SUPERVISOR]: [
    P.COMPANY_VIEW,
    P.PRODUCTS_VIEW,
    P.STOCK_VIEW,
    P.SALES_CREATE,
    P.SALES_VIEW,
    P.SALES_VOID,
    P.SALES_REFUND,
    P.TILLS_OPEN,
    P.TILLS_MANAGE,
    P.ORDERS_CREATE,
    P.REPORTS_VIEW,
  ],
  [COMPANY_ROLES.CASHIER]: [
    P.COMPANY_VIEW,
    P.PRODUCTS_VIEW,
    P.SALES_CREATE,
    P.TILLS_OPEN,
    P.ORDERS_CREATE,
  ],
  [COMPANY_ROLES.ATTENDANT]: [P.COMPANY_VIEW, P.PRODUCTS_VIEW, P.ORDERS_CREATE],
  [COMPANY_ROLES.STOCKIST]: [
    P.COMPANY_VIEW,
    P.PRODUCTS_VIEW,
    P.PRODUCTS_MANAGE,
    P.STOCK_VIEW,
    P.STOCK_MANAGE,
    P.STOCK_TRANSFER,
  ],
  [COMPANY_ROLES.ACCOUNTANT]: [
    P.COMPANY_VIEW,
    P.PRODUCTS_VIEW,
    P.STOCK_VIEW,
    P.SALES_VIEW,
    P.REPORTS_VIEW,
    P.PAYMENTS_VIEW,
    P.EXPORTS_CREATE,
  ],
  [COMPANY_ROLES.RECEPTIONIST]: [
    P.COMPANY_VIEW,
    P.PRODUCTS_VIEW,
    P.SALES_CREATE,
    P.TILLS_OPEN,
    P.STAYS_MANAGE,
    P.STAYS_CHARGE,
  ],
  [COMPANY_ROLES.KITCHEN_STAFF]: [P.COMPANY_VIEW, P.ORDERS_PREPARE],
  [COMPANY_ROLES.AUDITOR]: [
    P.COMPANY_VIEW,
    P.AUDIT_VIEW,
    P.PRODUCTS_VIEW,
    P.STOCK_VIEW,
    P.SALES_VIEW,
    P.REPORTS_VIEW,
    P.PAYMENTS_VIEW,
    P.EXPORTS_CREATE,
  ],
});

const ROLE_RANK = Object.freeze({
  [COMPANY_ROLES.OWNER]: 100,
  [COMPANY_ROLES.MANAGER]: 80,
  [COMPANY_ROLES.SUPERVISOR]: 60,
  [COMPANY_ROLES.ACCOUNTANT]: 40,
  [COMPANY_ROLES.AUDITOR]: 40,
  [COMPANY_ROLES.CASHIER]: 40,
  [COMPANY_ROLES.ATTENDANT]: 40,
  [COMPANY_ROLES.STOCKIST]: 40,
  [COMPANY_ROLES.RECEPTIONIST]: 40,
  [COMPANY_ROLES.KITCHEN_STAFF]: 40,
});

const isCompanyRole = (roleKey) => Object.hasOwn(ROLE_PERMISSIONS, roleKey);

const permissionsFor = (roleKey) =>
  isCompanyRole(roleKey) ? ROLE_PERMISSIONS[roleKey] : [];

function canManageRole(actorRole, targetRole) {
  if (!isCompanyRole(actorRole) || !isCompanyRole(targetRole)) return false;
  if (actorRole === COMPANY_ROLES.OWNER) return true;
  return ROLE_RANK[targetRole] < ROLE_RANK[actorRole];
}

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
  ROLE_PERMISSIONS,
  ROLE_RANK,
  isCompanyRole,
  permissionsFor,
  canManageRole,
  ensureNotSoleOwner,
};
