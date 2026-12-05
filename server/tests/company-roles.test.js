require("./helpers/setup");

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const {
  COMPANY_ROLES,
  PERMISSIONS,
  ROLE_PERMISSIONS,
  ROLE_RANK,
  permissionsFor,
  canManageRole,
} = require("../src/modules/companies/validation/company.roles");

const R = COMPANY_ROLES;
const P = PERMISSIONS;

describe("company roles", () => {
  it("gives every role known permissions and a rank", () => {
    const known = new Set(Object.values(P));
    for (const role of Object.values(R)) {
      const permissions = ROLE_PERMISSIONS[role];
      assert.ok(permissions?.length, `${role} has permissions`);
      assert.ok(permissions.includes(P.COMPANY_VIEW), `${role} can view`);
      for (const p of permissions) assert.ok(known.has(p), `${role}: ${p}`);
      assert.equal(new Set(permissions).size, permissions.length);
      assert.equal(typeof ROLE_RANK[role], "number", `${role} has a rank`);
    }
  });

  it("keeps settings and locations for owners", () => {
    assert.deepEqual(
      [...permissionsFor(R.OWNER)].sort(),
      Object.values(P).sort(),
    );
    for (const role of Object.values(R).filter((r) => r !== R.OWNER)) {
      const permissions = permissionsFor(role);
      assert.ok(!permissions.includes(P.COMPANY_SETTINGS), role);
      assert.ok(!permissions.includes(P.ESTABLISHMENTS_MANAGE), role);
      assert.ok(!permissions.includes(P.BILLING_MANAGE), role);
    }
    assert.ok(permissionsFor(R.MANAGER).includes(P.MEMBERS_MANAGE));
  });

  it("keeps read-only roles read-only", () => {
    const writes = [
      P.PRODUCTS_MANAGE,
      P.STOCK_MANAGE,
      P.STOCK_TRANSFER,
      P.SALES_CREATE,
      P.SALES_VOID,
      P.SALES_REFUND,
      P.MEMBERS_MANAGE,
    ];
    for (const role of [R.ACCOUNTANT, R.AUDITOR, R.KITCHEN_STAFF]) {
      for (const p of writes) assert.ok(!permissionsFor(role).includes(p));
    }
  });

  it("knows nothing about unknown roles", () => {
    assert.deepEqual(permissionsFor("SYSTEM_ADMIN"), []);
    assert.deepEqual(permissionsFor("constructor"), []);
    assert.equal(canManageRole(R.OWNER, "SYSTEM_ADMIN"), false);
    assert.equal(canManageRole("toString", R.CASHIER), false);
  });

  it("lets members manage only roles below their own", () => {
    assert.equal(canManageRole(R.OWNER, R.OWNER), true);
    assert.equal(canManageRole(R.OWNER, R.MANAGER), true);
    assert.equal(canManageRole(R.MANAGER, R.SUPERVISOR), true);
    assert.equal(canManageRole(R.MANAGER, R.CASHIER), true);
    assert.equal(canManageRole(R.MANAGER, R.MANAGER), false);
    assert.equal(canManageRole(R.MANAGER, R.OWNER), false);
    assert.equal(canManageRole(R.SUPERVISOR, R.CASHIER), true);
    assert.equal(canManageRole(R.SUPERVISOR, R.SUPERVISOR), false);
    assert.equal(canManageRole(R.CASHIER, R.ATTENDANT), false);
  });

  it("seeds every role in a migration", () => {
    const dir = path.join(__dirname, "../prisma/migrations");
    const sql = fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) =>
        fs.readFileSync(path.join(dir, d.name, "migration.sql"), "utf8"),
      )
      .join("\n");
    for (const role of Object.values(R)) {
      assert.match(sql, new RegExp(`'${role}', '[^']+', 'BUSINESS'`), role);
    }
  });
});
