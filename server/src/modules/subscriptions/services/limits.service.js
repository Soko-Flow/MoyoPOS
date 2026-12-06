const env = require("../../../config/env");
const { AppError } = require("../../../errors");
const { resolveLimits } = require("../../plans/plan.limits");

const NOUNS = {
  establishments: "locations",
  members: "team members (pending invitations included)",
};

const COUNTERS = {
  establishments: (db, companyId) =>
    db.establishment.count({ where: { companyId, isActive: true } }),
  members: async (db, companyId) =>
    (await db.companyMember.count({ where: { companyId } })) +
    (await db.companyInvitation.count({
      where: { companyId, status: "PENDING", expiresAt: { gt: new Date() } },
    })),
};

const lock = (tx, companyId) =>
  tx.$executeRaw`SELECT pg_advisory_xact_lock(4201, hashtext(${companyId}))`;

async function planFor(db, companyId) {
  const sub = await db.subscription.findUnique({
    where: { companyId },
    select: { plan: { select: { key: true, name: true, limits: true } } },
  });
  if (!sub) return null;
  return { ...sub.plan, limits: resolveLimits(sub.plan.limits) };
}

async function usage(db, companyId) {
  const used = {};
  for (const [key, count] of Object.entries(COUNTERS))
    used[key] = await count(db, companyId);
  return used;
}

async function ensureCanAdd(tx, companyId, key, adding = 1) {
  await lock(tx, companyId);
  const plan = await planFor(tx, companyId);
  const limit = plan?.limits[key];
  if (limit === null || limit === undefined) return;
  const used = await COUNTERS[key](tx, companyId);
  if (used + adding > limit) {
    throw new AppError(
      `The ${plan.name} plan allows up to ${limit} ${NOUNS[key]}. Upgrade to add more.`,
      {
        statusCode: 403,
        code: "PLAN_LIMIT_REACHED",
        details: { key, limit, used, plan: plan.key },
      },
    );
  }
}

async function ensureFeature(db, companyId, feature) {
  const plan = await planFor(db, companyId);
  if (!plan || plan.limits[feature]) return;
  throw new AppError(`The ${plan.name} plan doesn't include this feature`, {
    statusCode: 403,
    code: "PLAN_FEATURE_UNAVAILABLE",
    details: { feature, plan: plan.key },
  });
}

/**
 * How many businesses one account can belong to (`COMPANY_MAX_PER_USER`,
 * one for now), counting every business, as owner or staff. Used when
 * creating a business and when joining one. The lock stops two parallel
 * requests from both passing the count.
 */
async function ensureCanJoinCompany(tx, userId) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(4202, hashtext(${userId}))`;
  const max = env.COMPANY_MAX_PER_USER;
  const count = await tx.companyMember.count({
    where: { userId, status: "ACTIVE" },
  });
  if (count < max) return;
  throw new AppError(
    max === 1
      ? "This account already belongs to a business. One business per account for now."
      : `An account can belong to at most ${max} businesses.`,
    { statusCode: 409, code: "COMPANY_LIMIT", details: { limit: max } },
  );
}

async function overLimits(db, companyId, plan) {
  const limits = resolveLimits(plan.limits);
  const used = await usage(db, companyId);
  const over = [];
  for (const [key, count] of Object.entries(used)) {
    if (limits[key] !== null && count > limits[key])
      over.push({ key, limit: limits[key], used: count });
  }
  const company = await db.company.findUnique({
    where: { id: companyId },
    select: {
      secondaryCurrencies: true,
      pawapayAccount: { select: { id: true } },
    },
  });
  if (company.secondaryCurrencies.length && !limits.secondaryCurrencies)
    over.push({ key: "secondaryCurrencies", inUse: true });
  if (company.pawapayAccount && !limits.mobileMoneyIntegration)
    over.push({ key: "mobileMoneyIntegration", inUse: true });
  return over;
}

async function ensureFits(db, companyId, plan) {
  const over = await overLimits(db, companyId, plan);
  if (!over.length) return;
  throw new AppError(
    `Your business uses more than the ${plan.name} plan allows. Remove the extra first.`,
    {
      statusCode: 409,
      code: "PLAN_TOO_SMALL",
      details: { plan: plan.key, over },
    },
  );
}

module.exports = {
  lock,
  planFor,
  usage,
  ensureCanAdd,
  ensureFeature,
  ensureCanJoinCompany,
  overLimits,
  ensureFits,
};
