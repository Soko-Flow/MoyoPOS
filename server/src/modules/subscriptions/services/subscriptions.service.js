const { getPrisma } = require("../../../lib/database");
const logger = require("../../../lib/logger").child({
  module: "subscriptions",
});
const { AppError } = require("../../../errors");
const { enqueue } = require("../../../queues");
const JOB_NAMES = require("../../../queues/jobNames");
const { writeAudit } = require("../../audit/audit.service");
const { notify } = require("../../notifications/notification.service");
const payments = require("../../payments/services/payments.service");
const platform = require("../../payments/services/platform.service");
const billing = require("../../billing/services/billing.service");
const billingConfig = require("../../billing/billing.config");
const { toPublicPlan } = require("../../plans/services/plans.service");
const { resolveLimits } = require("../../plans/plan.limits");
const { COMPANY_ROLES } = require("../../companies/validation/company.roles");
const rules = require("../subscriptions.rules");
const limits = require("./limits.service");

const INVOICE_REF = "subscription_invoice";
const CUSTOMER_MESSAGE = "MoyoPOS subscription";
const STALE_INVOICE_MS = 10 * 60_000;
const FINAL_PAYMENT = new Set(["COMPLETED", "FAILED", "REJECTED"]);
const BATCH = 200;

const fail = (statusCode, code, message, details) =>
  new AppError(message, { statusCode, code, ...(details && { details }) });

const planSelect = {
  id: true,
  key: true,
  name: true,
  description: true,
  monthlyPriceCents: true,
  yearlyPriceCents: true,
  trialDays: true,
  highlighted: true,
  limits: true,
  status: true,
  isPublic: true,
};
const subscriptionInclude = {
  plan: { select: planSelect },
  scheduledPlan: { select: planSelect },
};
const invoiceInclude = { plan: { select: { key: true, name: true } } };

const isoDate = (date) => (date ? date.toISOString().slice(0, 10) : null);
const localAmount = (minor, currency) => ({
  value: rules.minorToValue(minor, currency),
  currency,
});
const amountText = (minor, currency) =>
  `${rules.minorToValue(minor, currency).toLocaleString("en-US")} ${currency}`;

function toInvoice(inv) {
  return {
    id: inv.id,
    kind: inv.kind,
    status: inv.status,
    plan: inv.plan ? { key: inv.plan.key, name: inv.plan.name } : null,
    billingCycle: inv.billingCycle,
    amountUsd: inv.amountUsdCents / 100,
    amount: localAmount(inv.amountMinor, inv.currency),
    exchangeRate: inv.exchangeRate.toString(),
    periodStart: inv.periodStart,
    periodEnd: inv.periodEnd,
    paidAt: inv.paidAt,
    paymentId: inv.paymentId,
    createdAt: inv.createdAt,
  };
}

async function findPlanByKey(db, key, sub) {
  const plan = await db.plan.findUnique({ where: { key }, select: planSelect });
  const offered = plan?.status === "ACTIVE" && plan.isPublic;
  if (!plan || (!offered && plan.id !== sub?.planId))
    throw fail(404, "PLAN_NOT_FOUND", "This plan isn't available");
  return plan;
}

function initialTerms(plan, now, { allowTrial = true } = {}) {
  if (rules.isFree(plan))
    return {
      status: "ACTIVE",
      billingCycle: null,
      currentPeriodStart: now,
      currentPeriodEnd: null,
    };
  if (allowTrial && plan.trialDays > 0) {
    const end = new Date(now.getTime() + plan.trialDays * rules.DAY_MS);
    return {
      status: "TRIALING",
      trialEndsAt: end,
      currentPeriodStart: now,
      currentPeriodEnd: end,
    };
  }
  return {
    status: "INCOMPLETE",
    currentPeriodStart: null,
    currentPeriodEnd: now,
  };
}

async function createSubscription(
  tx,
  companyId,
  plan,
  actorUserId,
  context,
  terms,
) {
  const sub = await tx.subscription.create({
    data: { companyId, planId: plan.id, ...terms },
  });
  await writeAudit(
    tx,
    {
      companyId,
      actorUserId,
      action: "subscription.started",
      targetId: sub.id,
      changes: {
        plan: { from: null, to: plan.key },
        status: { from: null, to: sub.status },
      },
    },
    context,
  );
  return sub;
}

const offersTrial = (plan) => !rules.isFree(plan) && plan.trialDays > 0;

/**
 * One free trial per owner, across all their businesses. Marks the user's
 * trial as used and returns true only the first time (atomic, so two
 * businesses created at once can't both get one).
 */
async function claimTrial(tx, userId, now) {
  if (!userId) return false;
  const { count } = await tx.user.updateMany({
    where: { id: userId, trialUsedAt: null },
    data: { trialUsedAt: now },
  });
  return count === 1;
}

/** Whether this user can still start a free trial. */
async function trialAvailable(userId) {
  const user = await getPrisma().user.findUnique({
    where: { id: userId },
    select: { trialUsedAt: true },
  });
  return Boolean(user) && user.trialUsedAt === null;
}

async function startForNewCompany(
  tx,
  companyId,
  planKey,
  actorUserId,
  context,
  now = new Date(),
) {
  const plan = await findPlanByKey(tx, planKey);
  return await startOnPlan(tx, companyId, plan, actorUserId, context, now);
}

async function startOnPlan(tx, companyId, plan, actorUserId, context, now) {
  // A paid plan without a trial (or an owner whose trial is used) starts
  // INCOMPLETE: 7 days of grace to pay, then read-only.
  const allowTrial =
    offersTrial(plan) && (await claimTrial(tx, actorUserId, now));
  return await createSubscription(
    tx,
    companyId,
    plan,
    actorUserId,
    context,
    initialTerms(plan, now, { allowTrial }),
  );
}

/**
 * Onboarding: the owner creates the business first, then picks its plan.
 * Only for a business with no subscription yet (later changes go through
 * checkout, upgrade or PUT /plan). Extra currencies the plan doesn't allow
 * are removed rather than refused, since the owner chose them before seeing
 * the plans.
 */
async function startFirstPlan(companyId, user, { planKey }, context) {
  const now = new Date();
  await getPrisma().$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(4201, hashtext(${companyId}))`;
    const existing = await tx.subscription.findUnique({
      where: { companyId },
      select: { id: true },
    });
    if (existing)
      throw fail(
        409,
        "SUBSCRIPTION_EXISTS",
        "This business already has a plan. Change it from Billing.",
      );

    const plan = await findPlanByKey(tx, planKey);
    const company = await tx.company.findUnique({
      where: { id: companyId },
      select: { secondaryCurrencies: true },
    });
    if (
      company.secondaryCurrencies.length &&
      !resolveLimits(plan.limits).secondaryCurrencies
    ) {
      await tx.company.update({
        where: { id: companyId },
        data: { secondaryCurrencies: [] },
      });
      await writeAudit(
        tx,
        {
          companyId,
          actorUserId: user.id,
          action: "company.updated",
          targetId: companyId,
          changes: {
            secondaryCurrencies: { from: company.secondaryCurrencies, to: [] },
          },
        },
        context,
      );
    }

    await startOnPlan(tx, companyId, plan, user.id, context, now);
  });
  return await getSubscription(companyId, now);
}

const isBlocking = (inv, now) =>
  inv.status === "PENDING" &&
  (inv.paymentId !== null || now - inv.createdAt < STALE_INVOICE_MS);

async function getSubscription(companyId, now = new Date()) {
  const prisma = getPrisma();
  const sub = await prisma.subscription.findUnique({
    where: { companyId },
    include: subscriptionInclude,
  });
  if (!sub) return null;

  const status = rules.effectiveStatus(sub, now);
  const end = sub.currentPeriodEnd;
  const planLimits = resolveLimits(sub.plan.limits);
  const used = await limits.usage(prisma, companyId);
  const pending = await prisma.subscriptionInvoice.findFirst({
    where: { subscriptionId: sub.id, status: "PENDING" },
    orderBy: { createdAt: "desc" },
    include: invoiceInclude,
  });

  return {
    id: sub.id,
    status,
    access: rules.isReadOnly(status) ? "READ_ONLY" : "FULL",
    plan: toPublicPlan(sub.plan),
    billingCycle: sub.billingCycle,
    trialEndsAt: sub.trialEndsAt,
    currentPeriodStart: sub.currentPeriodStart,
    currentPeriodEnd: end,
    daysLeft: end ? rules.daysLeft(end, now) : null,
    graceEndsAt:
      status === "PAST_DUE" || status === "INCOMPLETE"
        ? rules.graceEndsAt(end)
        : null,
    cancelAtPeriodEnd: sub.cancelAtPeriodEnd,
    scheduledPlan: sub.scheduledPlan ? toPublicPlan(sub.scheduledPlan) : null,
    usage: Object.fromEntries(
      Object.entries(used).map(([key, n]) => [
        key,
        { used: n, limit: planLimits[key] },
      ]),
    ),
    pendingInvoice:
      pending && isBlocking(pending, now) ? toInvoice(pending) : null,
  };
}

async function loadBilling(db, companyId) {
  const company = await db.company.findUnique({
    where: { id: companyId },
    select: { id: true, name: true, country: true, currency: true },
  });
  const sub = await db.subscription.findUnique({
    where: { companyId },
    include: subscriptionInclude,
  });
  return { company, sub };
}

async function rateFor(db, company) {
  if (company.currency === "USD") return "1";
  const row = await db.exchangeRate.findUnique({
    where: { country: company.country },
  });
  if (!row || row.currency !== company.currency) {
    throw fail(
      409,
      "EXCHANGE_RATE_MISSING",
      `Paying in ${company.currency} isn't available yet. Contact Moyo support.`,
      { country: company.country, currency: company.currency },
    );
  }
  return row.rate.toString();
}

async function priced(db, company, quote) {
  const exchangeRate = await rateFor(db, company);
  return {
    ...quote,
    currency: company.currency,
    exchangeRate,
    amountMinor: rules.toLocalMinor(
      quote.amountUsdCents,
      company.currency,
      exchangeRate,
    ),
  };
}

const paidRunning = (sub, status, now) =>
  status === "ACTIVE" &&
  sub.currentPeriodEnd !== null &&
  sub.currentPeriodEnd > now;

async function periodQuote(db, company, sub, { planKey, billingCycle }, now) {
  const plan = planKey
    ? await findPlanByKey(db, planKey, sub)
    : (sub?.scheduledPlan ?? sub?.plan);
  if (!plan) throw fail(400, "PLAN_REQUIRED", "Choose a plan");
  if (rules.isFree(plan))
    throw fail(
      400,
      "PLAN_IS_FREE",
      "This plan is free. Switch to it instead of paying.",
    );
  const amountUsdCents = rules.periodPriceCents(plan, billingCycle);
  if (amountUsdCents === null || amountUsdCents === undefined)
    throw fail(
      400,
      "BILLING_CYCLE_UNAVAILABLE",
      "This plan can't be paid yearly",
    );

  const status = sub ? rules.effectiveStatus(sub, now) : null;
  if (sub && paidRunning(sub, status, now)) {
    const renewableFrom = new Date(
      sub.currentPeriodEnd.getTime() - rules.RENEW_AHEAD_DAYS * rules.DAY_MS,
    );
    if (now < renewableFrom)
      throw fail(
        409,
        "SUBSCRIPTION_NOT_DUE",
        "You can renew in the last 30 days of your plan",
        { renewableFrom },
      );
    if (plan.id !== sub.planId && rules.rank(plan) > rules.rank(sub.plan))
      throw fail(
        409,
        "UPGRADE_REQUIRES_PAYMENT",
        "Upgrade now first, then renew the new plan",
      );
  }
  if (sub && plan.id !== sub.planId && rules.rank(plan) < rules.rank(sub.plan))
    await limits.ensureFits(db, company.id, plan);

  const running =
    sub &&
    (status === "ACTIVE" || status === "TRIALING") &&
    sub.currentPeriodEnd > now;
  const periodStart = running ? sub.currentPeriodEnd : now;
  return await priced(db, company, {
    kind: "PERIOD",
    plan,
    billingCycle,
    amountUsdCents,
    periodStart,
    periodEnd: rules.addPeriod(periodStart, billingCycle),
    basePeriodEnd: null,
  });
}

async function upgradeQuote(db, company, sub, { planKey }, now) {
  if (!sub) throw fail(404, "SUBSCRIPTION_NOT_FOUND", "Choose a plan first");
  const status = rules.effectiveStatus(sub, now);
  if (!paidRunning(sub, status, now) || !sub.billingCycle)
    throw fail(
      409,
      "UPGRADE_NOT_AVAILABLE",
      "Only a paid, running plan can be upgraded. Pay for the new plan instead.",
    );
  if (sub.scheduledPlanId)
    throw fail(
      409,
      "PLAN_CHANGE_SCHEDULED",
      "Cancel the scheduled plan change first",
    );

  const plan = await findPlanByKey(db, planKey, sub);
  if (rules.rank(plan) <= rules.rank(sub.plan))
    throw fail(
      400,
      "NOT_AN_UPGRADE",
      "Choose a plan that costs more. Smaller plans start at the next renewal.",
    );
  const newCents = rules.periodPriceCents(plan, sub.billingCycle);
  if (newCents === null || newCents === undefined)
    throw fail(
      400,
      "BILLING_CYCLE_UNAVAILABLE",
      "This plan can't be paid yearly",
    );
  const oldCents = rules.periodPriceCents(sub.plan, sub.billingCycle) ?? 0;

  return await priced(db, company, {
    kind: "UPGRADE",
    plan,
    billingCycle: sub.billingCycle,
    amountUsdCents: rules.prorateCents(
      oldCents,
      newCents,
      sub.currentPeriodEnd,
      sub.billingCycle,
      now,
    ),
    periodStart: now,
    periodEnd: sub.currentPeriodEnd,
    basePeriodEnd: sub.currentPeriodEnd,
  });
}

const toQuote = (q) => ({
  kind: q.kind,
  plan: toPublicPlan(q.plan),
  billingCycle: q.billingCycle,
  amountUsd: q.amountUsdCents / 100,
  amount: localAmount(q.amountMinor, q.currency),
  exchangeRate: q.exchangeRate,
  periodStart: q.periodStart,
  periodEnd: q.periodEnd,
});

async function quote(
  companyId,
  { kind, planKey, billingCycle },
  now = new Date(),
) {
  const prisma = getPrisma();
  const { company, sub } = await loadBilling(prisma, companyId);
  const q =
    kind === "UPGRADE"
      ? await upgradeQuote(prisma, company, sub, { planKey }, now)
      : await periodQuote(prisma, company, sub, { planKey, billingCycle }, now);
  return toQuote(q);
}

async function pay(kind, companyId, user, input, context) {
  const prisma = getPrisma();
  const byKey = {
    companyId_idempotencyKey: {
      companyId,
      idempotencyKey: input.idempotencyKey,
    },
  };

  const replay = await prisma.payment.findUnique({
    where: byKey,
    include: { subscriptionInvoice: { include: invoiceInclude } },
  });
  if (replay) {
    if (!replay.subscriptionInvoice)
      throw fail(
        409,
        "IDEMPOTENCY_KEY_REUSED",
        "This Idempotency-Key was used for another payment",
      );
    return {
      invoice: toInvoice(replay.subscriptionInvoice),
      payment: await payments.getPayment(replay.id, { companyId }),
    };
  }

  const now = new Date();
  const invoice = await prisma.$transaction(async (tx) => {
    await limits.lock(tx, companyId);
    const { company, sub: current } = await loadBilling(tx, companyId);

    if (current) {
      const open = await tx.subscriptionInvoice.findMany({
        where: { subscriptionId: current.id, status: "PENDING" },
      });
      const blocking = open.find((inv) => isBlocking(inv, now));
      if (blocking)
        throw fail(
          409,
          "SUBSCRIPTION_PAYMENT_PENDING",
          "A subscription payment is already in progress",
          { invoiceId: blocking.id },
        );
      if (open.length)
        await tx.subscriptionInvoice.updateMany({
          where: { id: { in: open.map((inv) => inv.id) }, paymentId: null },
          data: { status: "FAILED" },
        });
    }

    const q =
      kind === "UPGRADE"
        ? await upgradeQuote(tx, company, current, input, now)
        : await periodQuote(tx, company, current, input, now);

    const sub =
      current ??
      (await createSubscription(
        tx,
        companyId,
        q.plan,
        user.id,
        context,
        initialTerms(q.plan, now, { allowTrial: false }),
      ));

    return await tx.subscriptionInvoice.create({
      data: {
        subscriptionId: sub.id,
        companyId,
        kind,
        planId: q.plan.id,
        billingCycle: q.billingCycle,
        amountUsdCents: q.amountUsdCents,
        currency: q.currency,
        exchangeRate: q.exchangeRate,
        amountMinor: q.amountMinor,
        basePeriodEnd: q.basePeriodEnd,
        createdById: user.id,
      },
      include: invoiceInclude,
    });
  });

  let payment;
  try {
    if (input.provider) {
      const { country } = await prisma.company.findUniqueOrThrow({
        where: { id: companyId },
        select: { country: true },
      });
      await platform.checkDeposit({
        country,
        currency: invoice.currency,
        provider: input.provider,
        amountMinor: invoice.amountMinor,
      });
    }
    payment = await payments.requestDeposit(
      {
        companyId,
        onPlatformAccount: true,
        purpose: "SUBSCRIPTION",
        amount: Number(invoice.amountMinor),
        currency: invoice.currency,
        phoneNumber: input.phoneNumber,
        provider: input.provider,
        customerMessage: CUSTOMER_MESSAGE,
        referenceType: INVOICE_REF,
        referenceId: invoice.id,
        idempotencyKey: input.idempotencyKey,
        initiatedById: user.id,
      },
      context,
    );
  } catch (err) {
    const started = await prisma.payment.findFirst({
      where: { referenceType: INVOICE_REF, referenceId: invoice.id },
      select: { id: true },
    });
    if (!started)
      await prisma.subscriptionInvoice.deleteMany({
        where: { id: invoice.id, status: "PENDING" },
      });
    throw err;
  }

  await prisma.subscriptionInvoice.updateMany({
    where: { id: invoice.id, paymentId: null },
    data: { paymentId: payment.id },
  });
  return { invoice: toInvoice({ ...invoice, paymentId: payment.id }), payment };
}

async function companyMarket(companyId) {
  const company = await getPrisma().company.findUnique({
    where: { id: companyId },
    select: { country: true, currency: true },
  });
  if (!company)
    throw fail(404, "COMPANY_NOT_FOUND", "This business doesn't exist");
  return company;
}

// The mobile money providers this business can pay its subscription with.
const paymentOptions = async (companyId) =>
  await platform.depositOptions(await companyMarket(companyId));

const predictProvider = async (companyId, { phoneNumber }) =>
  await platform.predictProvider({
    ...(await companyMarket(companyId)),
    phoneNumber,
  });

const checkout = (companyId, user, input, context) =>
  pay("PERIOD", companyId, user, input, context);
const upgrade = (companyId, user, input, context) =>
  pay("UPGRADE", companyId, user, input, context);

async function findSubscription(db, companyId) {
  const sub = await db.subscription.findUnique({
    where: { companyId },
    include: subscriptionInclude,
  });
  if (!sub)
    throw fail(
      404,
      "SUBSCRIPTION_NOT_FOUND",
      "This business has no plan yet. Choose one first.",
    );
  return sub;
}

const paidAheadFor = (sub) => ({
  subscriptionId: sub.id,
  status: "PAID",
  kind: "PERIOD",
  planId: sub.scheduledPlanId,
  basePeriodEnd: { not: null },
});

const scheduledIsPaid = (db, sub, now) =>
  db.subscriptionInvoice.findFirst({
    where: { ...paidAheadFor(sub), periodStart: { gt: now } },
    select: { id: true },
  });

async function changePlan(
  companyId,
  user,
  { planKey },
  context,
  now = new Date(),
) {
  await getPrisma().$transaction(async (tx) => {
    await limits.lock(tx, companyId);
    const sub = await findSubscription(tx, companyId);
    const plan = await findPlanByKey(tx, planKey, sub);
    if (plan.id === sub.planId || plan.id === sub.scheduledPlanId)
      throw fail(409, "PLAN_UNCHANGED", "This plan is already chosen");

    const status = rules.effectiveStatus(sub, now);
    const lower = rules.rank(plan) < rules.rank(sub.plan);
    if (lower) await limits.ensureFits(tx, companyId, plan);

    if (paidRunning(sub, status, now) && sub.billingCycle) {
      if (!lower)
        throw fail(
          409,
          "UPGRADE_REQUIRES_PAYMENT",
          "Pay the difference to upgrade now",
        );
      if (sub.scheduledPlanId && (await scheduledIsPaid(tx, sub, now)))
        throw fail(
          409,
          "PLAN_CHANGE_PAID",
          "The next period is already paid for another plan",
        );
      await tx.subscription.update({
        where: { id: sub.id },
        data: { scheduledPlanId: plan.id },
      });
      await writeAudit(
        tx,
        {
          companyId,
          actorUserId: user.id,
          action: "subscription.change_scheduled",
          targetId: sub.id,
          changes: {
            plan: { from: sub.plan.key, to: plan.key },
            startsAt: { from: null, to: sub.currentPeriodEnd.toISOString() },
          },
        },
        context,
      );
      return;
    }

    let data;
    if (rules.isFree(plan)) {
      data = { ...initialTerms(plan, now), cancelAtPeriodEnd: false };
    } else if (status === "TRIALING" || status === "INCOMPLETE") {
      data = {};
    } else if (status === "ACTIVE") {
      // Free plan → paid plan: a trial only if neither this business nor
      // the owner making the change has had one.
      const allowTrial =
        !sub.trialEndsAt &&
        offersTrial(plan) &&
        (await claimTrial(tx, user.id, now));
      data = initialTerms(plan, now, { allowTrial });
    } else {
      throw fail(
        409,
        "PAYMENT_REQUIRED",
        "Pay for the plan you want to continue",
      );
    }

    await tx.subscription.update({
      where: { id: sub.id },
      data: {
        ...data,
        planId: plan.id,
        scheduledPlanId: null,
        reminderStage: 0,
      },
    });
    await writeAudit(
      tx,
      {
        companyId,
        actorUserId: user.id,
        action: "subscription.plan_changed",
        targetId: sub.id,
        changes: { plan: { from: sub.plan.key, to: plan.key } },
      },
      context,
    );
  });
  return await getSubscription(companyId, now);
}

async function cancelScheduledChange(
  companyId,
  user,
  context,
  now = new Date(),
) {
  await getPrisma().$transaction(async (tx) => {
    await limits.lock(tx, companyId);
    const sub = await findSubscription(tx, companyId);
    if (!sub.scheduledPlanId)
      throw fail(409, "NO_SCHEDULED_CHANGE", "No plan change is scheduled");
    if (await scheduledIsPaid(tx, sub, now))
      throw fail(
        409,
        "PLAN_CHANGE_PAID",
        "The next period is already paid for this plan",
      );
    await tx.subscription.update({
      where: { id: sub.id },
      data: { scheduledPlanId: null },
    });
    await writeAudit(
      tx,
      {
        companyId,
        actorUserId: user.id,
        action: "subscription.change_canceled",
        targetId: sub.id,
        changes: { scheduledPlan: { from: sub.scheduledPlan.key, to: null } },
      },
      context,
    );
  });
  return await getSubscription(companyId, now);
}

async function setCancel(companyId, user, cancel, context, now = new Date()) {
  await getPrisma().$transaction(async (tx) => {
    await limits.lock(tx, companyId);
    const sub = await findSubscription(tx, companyId);
    const status = rules.effectiveStatus(sub, now);
    const running =
      (status === "ACTIVE" || status === "TRIALING") &&
      sub.currentPeriodEnd > now;
    if (!running)
      throw fail(
        409,
        "SUBSCRIPTION_NOT_RUNNING",
        "There is no running period to change",
      );
    if (sub.cancelAtPeriodEnd === cancel)
      throw fail(
        409,
        cancel ? "ALREADY_CANCELED" : "NOT_CANCELED",
        cancel ? "Renewal is already off" : "Renewal is already on",
      );
    await tx.subscription.update({
      where: { id: sub.id },
      data: { cancelAtPeriodEnd: cancel },
    });
    await writeAudit(
      tx,
      {
        companyId,
        actorUserId: user.id,
        action: cancel
          ? "subscription.renewal_canceled"
          : "subscription.renewal_resumed",
        targetId: sub.id,
        changes: { cancelAtPeriodEnd: { from: !cancel, to: cancel } },
      },
      context,
    );
  });
  return await getSubscription(companyId, now);
}

const cancelRenewal = (companyId, user, context) =>
  setCancel(companyId, user, true, context);
const resumeRenewal = (companyId, user, context) =>
  setCancel(companyId, user, false, context);

async function listInvoices(companyId, { page, limit }) {
  const prisma = getPrisma();
  const where = { companyId };
  const [rows, total] = await prisma.$transaction([
    prisma.subscriptionInvoice.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * limit,
      take: limit,
      include: invoiceInclude,
    }),
    prisma.subscriptionInvoice.count({ where }),
  ]);
  return { items: rows.map(toInvoice), total };
}

async function getInvoice(companyId, invoiceId) {
  const inv = await getPrisma().subscriptionInvoice.findFirst({
    where: { id: invoiceId, companyId },
    include: invoiceInclude,
  });
  if (!inv) throw fail(404, "INVOICE_NOT_FOUND", "Invoice not found");
  return toInvoice(inv);
}

async function checkInvoice(companyId, invoiceId) {
  const inv = await getInvoice(companyId, invoiceId);
  if (inv.status === "PENDING" && inv.paymentId) {
    const payment = await payments.checkStatus(inv.paymentId, { companyId });
    if (FINAL_PAYMENT.has(payment.status)) await payments.settle(payment.id);
  }
  return await getInvoice(companyId, invoiceId);
}

async function queueEmail(user, variables) {
  try {
    await enqueue(
      "email",
      JOB_NAMES.EMAIL.SEND,
      {
        template: "subscription-notice",
        to: user.email,
        variables: { name: user.name, ...variables },
      },
      { removeOnComplete: true, removeOnFail: true },
    );
  } catch (err) {
    logger.error({ err }, "Could not queue a subscription email");
  }
}

async function tellOwners(companyId, type, data, email) {
  const prisma = getPrisma();
  const company = await prisma.company.findUnique({
    where: { id: companyId },
    select: { name: true },
  });
  if (!company) return;
  const owners = await prisma.companyMember.findMany({
    where: { companyId, status: "ACTIVE", role: { key: COMPANY_ROLES.OWNER } },
    select: { user: { select: { id: true, name: true, email: true } } },
  });
  for (const { user } of owners) {
    await notify(type, {
      userId: user.id,
      data: { company: company.name, companyId, ...data },
    });
    if (email)
      await queueEmail(user, {
        company: company.name,
        plan: data.planName,
        ...email,
      });
  }
}

async function onPaymentSettled(payment) {
  if (payment.reference?.type !== INVOICE_REF) return;
  const now = new Date();

  const outcome = await getPrisma().$transaction(async (tx) => {
    const invoice = await tx.subscriptionInvoice.findUnique({
      where: { id: payment.reference.id },
      include: {
        plan: { select: planSelect },
        subscription: { include: subscriptionInclude },
      },
    });
    if (!invoice || invoice.status !== "PENDING") return null;
    await limits.lock(tx, invoice.companyId);

    if (payment.status !== "COMPLETED") {
      const claimed = await tx.subscriptionInvoice.updateMany({
        where: { id: invoice.id, status: "PENDING" },
        data: { status: "FAILED", paymentId: payment.id },
      });
      return claimed.count ? { invoice, paid: false } : null;
    }

    const sub = invoice.subscription;
    let data;
    let period;
    if (invoice.kind === "UPGRADE") {
      data = { planId: invoice.planId, scheduledPlanId: null };
      period = { periodStart: now, periodEnd: sub.currentPeriodEnd };
    } else {
      const status = rules.effectiveStatus(sub, now);
      const running =
        (status === "ACTIVE" || status === "TRIALING") &&
        sub.currentPeriodEnd > now;
      const start = running ? sub.currentPeriodEnd : now;
      const end = rules.addPeriod(start, invoice.billingCycle);
      const later =
        running && status === "ACTIVE" && invoice.planId !== sub.planId;
      period = {
        periodStart: start,
        periodEnd: end,
        ...(later && { basePeriodEnd: start }),
      };
      data = {
        status: "ACTIVE",
        billingCycle: invoice.billingCycle,
        currentPeriodStart: running ? sub.currentPeriodStart : start,
        currentPeriodEnd: end,
        planId: later ? sub.planId : invoice.planId,
        scheduledPlanId: later ? invoice.planId : null,
        cancelAtPeriodEnd: false,
        reminderStage: 0,
      };
    }

    const claimed = await tx.subscriptionInvoice.updateMany({
      where: { id: invoice.id, status: "PENDING" },
      data: { status: "PAID", paidAt: now, paymentId: payment.id, ...period },
    });
    if (!claimed.count) return null;
    await billing.numberSubscriptionInvoice(tx, invoice.id);
    await tx.subscription.update({ where: { id: sub.id }, data });
    await writeAudit(tx, {
      companyId: invoice.companyId,
      actorUserId: invoice.createdById,
      action: "subscription.paid",
      targetId: sub.id,
      changes: {
        invoice: { from: null, to: invoice.id },
        kind: { from: null, to: invoice.kind },
        plan: { from: sub.plan.key, to: invoice.plan.key },
        ...(data.currentPeriodEnd && {
          periodEnd: {
            from: sub.currentPeriodEnd?.toISOString() ?? null,
            to: data.currentPeriodEnd.toISOString(),
          },
        }),
      },
    });
    return { invoice: { ...invoice, ...period }, paid: true };
  });

  if (!outcome) return;
  const { invoice, paid } = outcome;
  const amount = amountText(invoice.amountMinor, invoice.currency);
  const periodEnd = paid ? isoDate(invoice.periodEnd) : null;
  // A paid invoice is emailed as the invoice and receipt (PDFs); the short
  // notice email is only the fallback until the seller details are set.
  const sendDocuments = paid && billingConfig.seller() !== null;
  await tellOwners(
    invoice.companyId,
    paid ? "billing.payment_succeeded" : "billing.payment_failed",
    { planName: invoice.plan.name, amount, ...(periodEnd && { periodEnd }) },
    sendDocuments
      ? null
      : {
          kind: paid ? "payment_succeeded" : "payment_failed",
          amount,
          ...(periodEnd && { date: periodEnd }),
        },
  );
  if (sendDocuments) await billing.sendSubscriptionDocuments(invoice.id);
}

payments.onSettled("SUBSCRIPTION", onPaymentSettled);

async function eachRow(model, args, handle) {
  let after;
  for (;;) {
    const rows = await model.findMany({
      ...args,
      where: { ...args.where, ...(after && { id: { gt: after } }) },
      orderBy: { id: "asc" },
      take: BATCH,
    });
    if (!rows.length) return;
    for (const row of rows) {
      try {
        await handle(row);
      } catch (err) {
        logger.error(
          { err, subscriptionId: row.id },
          "Subscription tick failed",
        );
      }
    }
    after = rows.at(-1).id;
  }
}

const STATUS_NOTICES = {
  PAST_DUE: "billing.past_due",
  READ_ONLY: "billing.read_only",
  CANCELED: "billing.canceled",
};

async function applyScheduledChanges(prisma, now, counts) {
  await eachRow(
    prisma.subscription,
    {
      where: { scheduledPlanId: { not: null } },
      include: subscriptionInclude,
    },
    async (sub) => {
      const paid = await prisma.subscriptionInvoice.findFirst({
        where: { ...paidAheadFor(sub), periodStart: { lte: now } },
        select: { id: true },
      });
      const toFree =
        rules.isFree(sub.scheduledPlan) &&
        sub.currentPeriodEnd !== null &&
        sub.currentPeriodEnd <= now;
      if (!paid && !toFree) return;

      const moved = await prisma.$transaction(async (tx) => {
        const updated = await tx.subscription.updateMany({
          where: { id: sub.id, scheduledPlanId: sub.scheduledPlanId },
          data: {
            planId: sub.scheduledPlanId,
            scheduledPlanId: null,
            ...(!paid && {
              ...initialTerms(sub.scheduledPlan, now),
              reminderStage: 0,
            }),
          },
        });
        if (!updated.count) return false;
        await writeAudit(tx, {
          companyId: sub.companyId,
          actorUserId: null,
          action: "subscription.plan_changed",
          targetId: sub.id,
          changes: { plan: { from: sub.plan.key, to: sub.scheduledPlan.key } },
        });
        return true;
      });
      if (moved) counts.switched += 1;
    },
  );
}

async function applyStatuses(prisma, now, counts) {
  const graceStart = new Date(now.getTime() - rules.GRACE_DAYS * rules.DAY_MS);
  await eachRow(
    prisma.subscription,
    {
      where: {
        OR: [
          {
            status: { in: ["TRIALING", "ACTIVE"] },
            currentPeriodEnd: { lte: now },
          },
          {
            status: { in: ["PAST_DUE", "INCOMPLETE"] },
            currentPeriodEnd: { lte: graceStart },
          },
        ],
      },
      include: { plan: { select: { name: true } } },
    },
    async (sub) => {
      const next = rules.effectiveStatus(sub, now);
      if (next === sub.status) return;
      const moved = await prisma.subscription.updateMany({
        where: {
          id: sub.id,
          status: sub.status,
          currentPeriodEnd: sub.currentPeriodEnd,
        },
        data: { status: next },
      });
      if (!moved.count) return;
      counts.statuses += 1;
      const notice = STATUS_NOTICES[next];
      if (!notice) return;
      const graceEnd = isoDate(rules.graceEndsAt(sub.currentPeriodEnd));
      const pastDue = next === "PAST_DUE";
      await tellOwners(
        sub.companyId,
        notice,
        { planName: sub.plan.name, ...(pastDue && { graceEndsAt: graceEnd }) },
        { kind: next.toLowerCase(), ...(pastDue && { date: graceEnd }) },
      );
    },
  );
}

async function sendReminders(prisma, now, counts) {
  const horizon = new Date(
    now.getTime() + rules.REMINDER_DAYS[0] * rules.DAY_MS,
  );
  await eachRow(
    prisma.subscription,
    {
      where: {
        status: { in: ["TRIALING", "ACTIVE"] },
        cancelAtPeriodEnd: false,
        currentPeriodEnd: { gt: now, lte: horizon },
        reminderStage: { lt: rules.REMINDER_DAYS.length },
      },
      include: subscriptionInclude,
    },
    async (sub) => {
      const left = rules.daysLeft(sub.currentPeriodEnd, now);
      const stage = rules.reminderStageFor(left);
      if (stage <= sub.reminderStage) return;
      const moved = await prisma.subscription.updateMany({
        where: { id: sub.id, reminderStage: sub.reminderStage },
        data: { reminderStage: stage },
      });
      if (
        !moved.count ||
        (sub.scheduledPlan && rules.isFree(sub.scheduledPlan))
      )
        return;
      counts.reminders += 1;
      const plan = sub.scheduledPlan ?? sub.plan;
      const trial = sub.status === "TRIALING";
      const date = isoDate(sub.currentPeriodEnd);
      await tellOwners(
        sub.companyId,
        "billing.renewal_due",
        { planName: plan.name, daysLeft: left, trial, endsAt: date },
        { kind: "renewal_due", daysLeft: left, trial, date },
      );
    },
  );
}

async function tick(now = new Date()) {
  const prisma = getPrisma();
  const counts = { switched: 0, statuses: 0, reminders: 0 };
  await applyScheduledChanges(prisma, now, counts);
  await applyStatuses(prisma, now, counts);
  await sendReminders(prisma, now, counts);
  logger.info(counts, "Subscription tick");
  return counts;
}

/**
 * The short status the business list shows: `null` when the business has no
 * subscription. `sub` needs `status`, `currentPeriodEnd` and
 * `cancelAtPeriodEnd`.
 */
function billingSummary(sub, now = new Date()) {
  if (!sub) return null;
  const status = rules.effectiveStatus(sub, now);
  return { status, access: rules.isReadOnly(status) ? "READ_ONLY" : "FULL" };
}

module.exports = {
  INVOICE_REF,
  trialAvailable,
  billingSummary,
  startForNewCompany,
  startFirstPlan,
  getSubscription,
  quote,
  paymentOptions,
  predictProvider,
  checkout,
  upgrade,
  changePlan,
  cancelScheduledChange,
  cancelRenewal,
  resumeRenewal,
  listInvoices,
  getInvoice,
  checkInvoice,
  onPaymentSettled,
  tick,
};
