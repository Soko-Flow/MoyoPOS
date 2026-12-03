const { AppError } = require("../../errors");

const ROLES = Object.freeze({ SYSTEM_ADMIN: "SYSTEM_ADMIN" });
const SYSTEM_ROLES = Object.freeze([ROLES.SYSTEM_ADMIN]);

async function ensureNotLastAdmin(db, userId) {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { role: { select: { key: true } } },
  });
  if (user?.role?.key !== ROLES.SYSTEM_ADMIN) return;

  const others = await db.user.count({
    where: {
      id: { not: userId },
      status: "ACTIVE",
      role: { key: ROLES.SYSTEM_ADMIN },
    },
  });
  if (others === 0) {
    throw new AppError("This is the last system admin. Add another first.", {
      statusCode: 409,
      code: "LAST_ADMIN",
    });
  }
}

module.exports = { ROLES, SYSTEM_ROLES, ensureNotLastAdmin };
