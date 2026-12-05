const { getPrisma } = require("../../../lib/database");
const { resolveLimits } = require("../plan.limits");

const PRICE_CURRENCY = "USD";

const price = (cents) =>
  cents === null || cents === undefined
    ? null
    : { amount: cents / 100, currency: PRICE_CURRENCY };

function toPublicPlan(plan) {
  return {
    key: plan.key,
    name: plan.name,
    description: plan.description,
    monthlyPrice: price(plan.monthlyPriceCents),
    yearlyPrice: price(plan.yearlyPriceCents),
    trialDays: plan.trialDays,
    highlighted: plan.highlighted,
    limits: resolveLimits(plan.limits),
  };
}

async function listPublicPlans() {
  const plans = await getPrisma().plan.findMany({
    where: { status: "ACTIVE", isPublic: true },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
  });
  return plans.map(toPublicPlan);
}

module.exports = { PRICE_CURRENCY, price, toPublicPlan, listPublicPlans };
