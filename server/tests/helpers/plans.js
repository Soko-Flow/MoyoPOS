const { LIMITS } = require("../../src/modules/plans/plan.limits");
const { isUniqueViolation } = require("../../src/lib/prismaErrors");

const TEST_PLAN = "test-unlimited";

async function ensureTestPlan(prisma) {
  const limits = Object.fromEntries(
    Object.entries(LIMITS).map(([key, limit]) => [
      key,
      limit.type === "count" ? null : true,
    ]),
  );
  try {
    await prisma.plan.upsert({
      where: { key: TEST_PLAN },
      update: {
        limits,
        status: "ACTIVE",
        isPublic: true,
        monthlyPriceCents: 0,
        yearlyPriceCents: null,
      },
      create: {
        key: TEST_PLAN,
        name: "Test (unlimited)",
        monthlyPriceCents: 0,
        trialDays: 0,
        isPublic: true,
        sortOrder: 1000,
        limits,
      },
    });
  } catch (err) {
    if (!isUniqueViolation(err)) throw err;
  }
  return TEST_PLAN;
}

module.exports = { TEST_PLAN, ensureTestPlan };
