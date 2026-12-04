const env = require("../config/env");

/** @type {import("@prisma/client").PrismaClient | undefined} */
let database;

/** @returns {import("@prisma/client").PrismaClient} */
function getPrisma() {
  if (database) return database;

  if (!env.DATABASE_URL) {
    throw new Error("DATABASE_URL is required to use the database");
  }

  const { PrismaPg } = require("@prisma/adapter-pg");
  const { PrismaClient } = require("@prisma/client");

  const adapter = new PrismaPg({
    connectionString: env.DATABASE_URL,
  });

  database = new PrismaClient({ adapter });
  return database;
}

async function disconnectPrisma() {
  if (!database) return;

  await database.$disconnect();
  database = undefined;
}

async function pingDatabase() {
  if (!env.DATABASE_URL) return "disabled";
  try {
    await Promise.race([
      getPrisma().$queryRaw`SELECT 1`,
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error("timeout")), 1000).unref(),
      ),
    ]);
    return "up";
  } catch {
    return "down";
  }
}

module.exports = { getPrisma, disconnectPrisma, pingDatabase };
