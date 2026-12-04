const COMPANY_ROLES = Object.freeze({ OWNER: "OWNER" });

const PERMISSIONS = Object.freeze({
  COMPANY_VIEW: "company.view",
  COMPANY_SETTINGS: "company.settings",
  ESTABLISHMENTS_MANAGE: "establishments.manage",
  MEMBERS_MANAGE: "members.manage",
});

const ALL_PERMISSIONS = Object.freeze(Object.values(PERMISSIONS));

const ROLE_PERMISSIONS = Object.freeze({
  [COMPANY_ROLES.OWNER]: ALL_PERMISSIONS,
});

const permissionsFor = (roleKey) => ROLE_PERMISSIONS[roleKey] ?? [];

module.exports = { COMPANY_ROLES, PERMISSIONS, permissionsFor };
