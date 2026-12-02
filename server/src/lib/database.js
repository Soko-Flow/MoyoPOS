const env = require("../config/env");

let database;

function getPrisma() {
  if (database) return database;

  if (!env.DATABASE_URL) {
    throw new Error("DATABASE_URL is required to use the database");
  }

  const { PrismaPg } = require("@prisma/adapter-pg");
  const { PrismaClient } = require("../generated/prisma/client.ts");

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

module.exports = { getPrisma, disconnectPrisma };
