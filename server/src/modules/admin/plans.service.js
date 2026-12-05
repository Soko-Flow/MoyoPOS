const { getPrisma } = require("../../lib/database");
const logger = require("../../lib/logger").child({ module: "admin.plans" });
const { AppError, ConflictError, NotFoundError } = require("../../errors");
const { isUniqueViolation } = require("../../lib/prismaErrors");
const { writeAudit } = require("../audit/audit.service");
const { recordEvent } = require("../security/security.service");
const { catalogue, resolveLimits } = require("../plans/plan.limits");
const { price } = require("../plans/services/plans.service");
const { approvalStep, consume } = require("./admin.approvals");

const PRICE_CHANGE = "admin.plan.price";

const FIELDS = [
  "name",
  "description",
  "monthlyPriceCents",
  "yearlyPriceCents",
  "trialDays",
  "isPublic",
  "highlighted",
  "sortOrder",
];

const planSelect = {
  id: true,
  key: true,
  name: true,
  description: true,
  monthlyPriceCents: true,
  yearlyPriceCents: true,
  trialDays: true,
  limits: true,
  status: true,
  isPublic: true,
  highlighted: true,
  sortOrder: true,
  createdAt: true,
  updatedAt: true,
  createdBy: { select: { id: true, name: true } },
};

function toData({ monthlyPrice, yearlyPrice, ...rest }) {
  return {
    ...rest,
    ...(monthlyPrice !== undefined && { monthlyPriceCents: monthlyPrice }),
    ...(yearlyPrice !== undefined && { yearlyPriceCents: yearlyPrice }),
  };
}

const dollarsOrNone = (cents) =>
  cents === null || cents === undefined ? "none" : `${cents / 100} USD`;

const toAdminPlan = (plan) => ({
  id: plan.id,
  key: plan.key,
  name: plan.name,
  description: plan.description,
  monthlyPrice: price(plan.monthlyPriceCents),
  yearlyPrice: price(plan.yearlyPriceCents),
  trialDays: plan.trialDays,
  limits: resolveLimits(plan.limits),
  status: plan.status,
  isPublic: plan.isPublic,
  highlighted: plan.highlighted,
  sortOrder: plan.sortOrder,
  createdBy: plan.createdBy,
  createdAt: plan.createdAt,
  updatedAt: plan.updatedAt,
});

const eventFor = (admin, planId, context) => ({
  userId: admin.id,
  actorUserId: admin.id,
  context,
  target: { type: "plan", id: planId },
});

const keyExists = () =>
  new AppError("A plan with this key already exists", {
    statusCode: 409,
    code: "PLAN_KEY_EXISTS",
  });

async function findPlan(db, id) {
  const plan = await db.plan.findUnique({
    where: { id },
    select: planSelect,
  });
  if (!plan) throw new NotFoundError("Plan not found");
  return plan;
}

function changesBetween(before, after) {
  const changes = {};
  for (const field of FIELDS) {
    if (after[field] === undefined) continue;
    const from = before?.[field] ?? null;
    const to = after[field] ?? null;
    if (from !== to) changes[field] = { from, to };
  }
  const oldLimits = resolveLimits(before?.limits);
  const newLimits = resolveLimits(after.limits ?? before?.limits);
  for (const [limit, to] of Object.entries(newLimits)) {
    if (oldLimits[limit] !== to || !before) {
      changes[`limits.${limit}`] = {
        from: before ? oldLimits[limit] : null,
        to,
      };
    }
  }
  return changes;
}

async function list({ status }) {
  const plans = await getPrisma().plan.findMany({
    where: { status },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    select: planSelect,
  });
  return plans.map(toAdminPlan);
}

async function get(id) {
  return toAdminPlan(await findPlan(getPrisma(), id));
}

const limitCatalogue = () => catalogue();

async function create(admin, body, context) {
  let plan;
  try {
    plan = await getPrisma().$transaction(async (tx) => {
      const created = await tx.plan.create({
        data: { ...toData(body), createdById: admin.id },
        select: planSelect,
      });
      await writeAudit(
        tx,
        {
          companyId: null,
          actorUserId: admin.id,
          action: "plan.created",
          targetId: created.id,
          changes: {
            key: { from: null, to: created.key },
            ...changesBetween(null, created),
          },
        },
        context,
      );
      await recordEvent(
        "admin_plan_created",
        {
          ...eventFor(admin, created.id, context),
          metadata: { key: created.key },
        },
        tx,
      );
      return created;
    });
  } catch (err) {
    if (isUniqueViolation(err, "key")) throw keyExists();
    throw err;
  }
  logger.info({ adminId: admin.id, planId: plan.id }, "Plan created");
  return toAdminPlan(plan);
}

async function update(admin, id, body, context) {
  const { approvalId, ...fields } = body;
  const input = toData(fields);
  const prisma = getPrisma();
  const current = await findPlan(prisma, id);

  const data = {
    ...input,
    ...(input.limits && {
      limits: { ...resolveLimits(current.limits), ...input.limits },
    }),
  };
  const changes = changesBetween(current, data);
  if (Object.keys(changes).length === 0) return toAdminPlan(current);

  const priceChanged =
    "monthlyPriceCents" in changes || "yearlyPriceCents" in changes;

  const payload = {
    planId: id,
    updatedAt: current.updatedAt.toISOString(),
    changes: input,
  };
  if (priceChanged) {
    const monthly = data.monthlyPriceCents ?? current.monthlyPriceCents;
    const yearly =
      data.yearlyPriceCents === undefined
        ? current.yearlyPriceCents
        : data.yearlyPriceCents;
    const pending = await approvalStep(
      admin,
      body,
      PRICE_CHANGE,
      payload,
      {
        title: "Change plan price",
        plan: current.name,
        monthly: `${dollarsOrNone(current.monthlyPriceCents)} → ${dollarsOrNone(monthly)}`,
        yearly: `${dollarsOrNone(current.yearlyPriceCents)} → ${dollarsOrNone(yearly)}`,
      },
      context,
    );
    if (pending) return pending;
  }
  if (priceChanged) {
    const pending = await approvalStep(
      admin,
      body,
      PRICE_CHANGE,
      payload,
      {
        title: "Change plan price",
        plan: current.name,
        monthly: `${current.monthlyPriceCents} → ${data.monthlyPriceCents ?? current.monthlyPriceCents} USD cents`,
        yearly: `${current.yearlyPriceCents ?? "none"} → ${
          data.yearlyPriceCents === undefined
            ? (current.yearlyPriceCents ?? "none")
            : (data.yearlyPriceCents ?? "none")
        } USD cents`,
      },
      context,
    );
    if (pending) return pending;
  }

  await prisma.$transaction(async (tx) => {
    if (priceChanged) {
      await consume(admin, approvalId, PRICE_CHANGE, payload, context)(tx);
    }
    const updated = await tx.plan.updateMany({
      where: { id, updatedAt: current.updatedAt },
      data,
    });
    if (updated.count === 0) {
      throw new ConflictError(
        "The plan changed meanwhile. Reload it and try again.",
      );
    }
    await writeAudit(
      tx,
      {
        companyId: null,
        actorUserId: admin.id,
        action: "plan.updated",
        targetId: id,
        changes,
      },
      context,
    );
    await recordEvent(
      "admin_plan_updated",
      {
        ...eventFor(admin, id, context),
        metadata: { key: current.key, priceChanged },
      },
      tx,
    );
  });

  logger.info({ adminId: admin.id, planId: id, priceChanged }, "Plan updated");
  return await get(id);
}

async function setStatus(admin, id, to, context) {
  const from = to === "ARCHIVED" ? "ACTIVE" : "ARCHIVED";
  const action = to === "ARCHIVED" ? "plan.archived" : "plan.restored";
  const event =
    to === "ARCHIVED" ? "admin_plan_archived" : "admin_plan_restored";

  await getPrisma().$transaction(async (tx) => {
    const current = await findPlan(tx, id);
    const changed = await tx.plan.updateMany({
      where: { id, status: from },
      data: { status: to },
    });
    if (changed.count === 0) {
      throw new ConflictError(
        to === "ARCHIVED"
          ? "The plan is already archived"
          : "The plan isn't archived",
      );
    }
    await writeAudit(
      tx,
      {
        companyId: null,
        actorUserId: admin.id,
        action,
        targetId: id,
        changes: { status: { from, to } },
      },
      context,
    );
    await recordEvent(
      event,
      { ...eventFor(admin, id, context), metadata: { key: current.key } },
      tx,
    );
  });
  return await get(id);
}

const archive = (admin, id, context) =>
  setStatus(admin, id, "ARCHIVED", context);
const restore = (admin, id, context) => setStatus(admin, id, "ACTIVE", context);

async function remove(admin, id, context) {
  await getPrisma().$transaction(async (tx) => {
    const current = await findPlan(tx, id);
    await tx.plan.delete({ where: { id } });
    await writeAudit(
      tx,
      {
        companyId: null,
        actorUserId: admin.id,
        action: "plan.deleted",
        targetId: id,
        changes: { key: { from: current.key, to: null } },
      },
      context,
    );
    await recordEvent(
      "admin_plan_deleted",
      { ...eventFor(admin, id, context), metadata: { key: current.key } },
      tx,
    );
  });
  logger.info({ adminId: admin.id, planId: id }, "Plan deleted");
}

module.exports = {
  ACTIONS: { PRICE_CHANGE },
  list,
  get,
  limitCatalogue,
  create,
  update,
  archive,
  restore,
  remove,
};
