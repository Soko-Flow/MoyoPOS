const { randomUUID } = require("node:crypto");
const pawapay = require("../../../lib/pawapay");
const { getPrisma } = require("../../../lib/database");
const { isUniqueViolation } = require("../../../lib/prismaErrors");
const logger = require("../../../lib/logger").child({ module: "payments" });
const { AppError } = require("../../../errors");
const { enqueue } = require("../../../queues");
const JOB_NAMES = require("../../../queues/jobNames");
const { CURRENCY_DECIMALS } = require("../../../utils/countries");
const { recordEvent } = require("../../security/security.service");
const { writeAudit } = require("../../audit/audit.service");
const config = require("../config/payments.config");
const clients = require("./clients.service");
const states = require("../config/payments.status");
const pawapayConf = require("../config/pawapay.configuration");
const limits = require("../../subscriptions/services/limits.service");

const FIRST_CHECK_MS = 60_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LOOKUP = Object.freeze({
  DEPOSIT: "getDeposit",
  PAYOUT: "getPayout",
  REFUND: "getRefund",
});
const ID_FIELD = Object.freeze({
  DEPOSIT: "depositId",
  PAYOUT: "payoutId",
  REFUND: "refundId",
});
const UNSIGNED_CALLBACKS =
  'pawaPay sends unsigned callbacks. Turn on "Sign all callbacks" in the pawaPay Dashboard.';

const settlementHandlers = new Map();

const notFound = () =>
  new AppError("Payment not found", {
    statusCode: 404,
    code: "PAYMENT_NOT_FOUND",
  });
const soon = (ms = FIRST_CHECK_MS) => new Date(Date.now() + ms);
const amountText = (minor, currency) =>
  pawapay.minorToAmount(minor, CURRENCY_DECIMALS[currency]);

function toPayment(p) {
  return {
    id: p.id,
    kind: p.kind,
    purpose: p.purpose,
    status: p.status,
    account: p.onPlatformAccount ? "PLATFORM" : "COMPANY",
    environment: p.environment,
    companyId: p.companyId,
    amount: Number(p.amountMinor),
    currency: p.currency,
    country: p.country,
    provider: p.provider,
    phoneNumber: p.phoneNumber,
    customerMessage: p.customerMessage,
    customer:
      p.customerName || p.customerEmail
        ? { name: p.customerName, email: p.customerEmail }
        : null,
    receiptNumber: p.receiptNumber ?? null,
    refundOfId: p.refundOfId,
    reference: p.referenceType
      ? { type: p.referenceType, id: p.referenceId }
      : null,
    failure: p.failureCode
      ? { code: p.failureCode, message: p.failureMessage }
      : null,
    providerTransactionId: p.providerTransactionId,
    initiatedById: p.initiatedById,
    submittedAt: p.submittedAt,
    completedAt: p.completedAt,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
    ...(p.events && {
      events: p.events.map((e) => ({
        id: e.id,
        source: e.source,
        status: e.status,
        failureCode: e.failureCode,
        occurredAt: e.occurredAt,
      })),
    }),
  };
}

const findPayment = async (id) =>
  toPayment(await getPrisma().payment.findUniqueOrThrow({ where: { id } }));

const fromPawapay = (data) => ({
  status: data?.status,
  failureReason: data?.failureReason,
  providerTransactionId: data?.providerTransactionId,
  amount: data?.amount,
  currency: data?.currency,
  country: data?.country,
  provider: (data?.payer ?? data?.recipient)?.accountDetails?.provider,
});

function amountMatches(payment, update) {
  if (update.amount === undefined && update.currency === undefined) return true;
  try {
    return (
      update.currency === payment.currency &&
      pawapay.formatAmount(String(update.amount)) ===
        amountText(payment.amountMinor, payment.currency)
    );
  } catch {
    return false;
  }
}

async function queueSettlement(paymentId, jobId = `settle-${paymentId}`) {
  try {
    await enqueue(
      "payments",
      JOB_NAMES.PAYMENTS.SETTLE,
      { paymentId },
      { jobId },
    );
  } catch (err) {
    logger.warn(
      { err, paymentId },
      "Could not queue settlement; the reconcile job will retry",
    );
  }
}

async function applyUpdate(paymentId, update, source, payload) {
  const result = await getPrisma().$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM payments WHERE id = ${paymentId} FOR UPDATE`;
    const payment = await tx.payment.findUnique({ where: { id: paymentId } });
    if (!payment) return { outcome: "missing" };

    const step = states.transition(payment.status, update.status);
    if (step !== "apply") return { outcome: step, payment, to: update.status };
    if (update.status === "COMPLETED" && !amountMatches(payment, update))
      return { outcome: "mismatch", payment };

    const final = states.isFinal(update.status);
    const failure = update.failureReason;
    const failureCode = failure
      ? String(failure.failureCode ?? "UNKNOWN").slice(0, 100)
      : null;
    const now = new Date();

    const saved = await tx.payment.update({
      where: { id: paymentId },
      data: {
        status: update.status,
        ...(failure && {
          failureCode,
          failureMessage: failure.failureMessage
            ? String(failure.failureMessage).slice(0, 500)
            : null,
        }),
        ...(update.providerTransactionId && {
          providerTransactionId: String(update.providerTransactionId).slice(
            0,
            100,
          ),
        }),
        ...(!payment.country &&
          update.country && { country: String(update.country).slice(0, 3) }),
        ...(!payment.provider &&
          update.provider && {
            provider: String(update.provider).slice(0, 50),
          }),
        completedAt: final ? now : null,
        nextCheckAt: final
          ? null
          : states.nextCheckAt(
              payment.checkCount,
              payment.submittedAt ?? now,
              now,
            ),
      },
    });

    await tx.paymentEvent.create({
      data: {
        paymentId,
        source,
        status: update.status,
        failureCode,
        payload: payload ?? undefined,
      },
    });

    if (update.status === "COMPLETED" && payment.onPlatformAccount) {
      await tx.platformLedgerEntry.create({
        data: {
          paymentId,
          kind: payment.kind,
          amountMinor:
            payment.kind === "DEPOSIT"
              ? payment.amountMinor
              : -payment.amountMinor,
          currency: payment.currency,
          country: saved.country,
          provider: saved.provider,
          environment: payment.environment,
        },
      });
    }
    return { outcome: "applied", payment: saved };
  });

  const target = { type: "payment", id: paymentId };
  if (result.outcome === "conflict") {
    logger.error(
      { paymentId, from: result.payment.status, to: result.to, source },
      "pawaPay reported a different final status",
    );
    await recordEvent("payment_status_conflict", {
      target,
      metadata: { from: result.payment.status, to: result.to },
    });
  } else if (result.outcome === "mismatch") {
    logger.error({ paymentId, source }, "pawaPay reported a different amount");
    await recordEvent("payment_amount_mismatch", {
      target,
      metadata: { kind: result.payment.kind },
    });
  } else if (
    result.outcome === "applied" &&
    states.isFinal(result.payment.status)
  ) {
    await queueSettlement(paymentId);
  }
  return result;
}

async function submit(payment, client, send) {
  const prisma = getPrisma();
  let response;
  try {
    response = await send(client);
  } catch (err) {
    if (!(err instanceof pawapay.PawapayError)) throw err;
    if (err.outcomeUnknown) {
      logger.warn(
        { paymentId: payment.id, code: err.code },
        "pawaPay outcome unknown",
      );
      await prisma.payment.update({
        where: { id: payment.id },
        data: { nextCheckAt: soon(30_000) },
      });
    } else {
      await applyUpdate(
        payment.id,
        {
          status: "REJECTED",
          failureReason: {
            failureCode: err.failureCode ?? err.code,
            failureMessage: err.message,
          },
        },
        "INITIATION",
      );
      if (err.code === "PAWAPAY_AUTH_FAILED" && payment.pawapayAccountId)
        await prisma.pawapayAccount.updateMany({
          where: { id: payment.pawapayAccountId },
          data: {
            status: "FAILING",
            lastError: err.message,
            lastCheckedAt: new Date(),
          },
        });
    }
    return await findPayment(payment.id);
  }

  if (response?.status === "REJECTED") {
    await applyUpdate(
      payment.id,
      { status: "REJECTED", failureReason: response.failureReason },
      "INITIATION",
      response,
    );
  } else if (
    response?.status === "ACCEPTED" ||
    response?.status === "ENQUEUED"
  ) {
    await applyUpdate(
      payment.id,
      { status: response.status },
      "INITIATION",
      response,
    );
  } else {
    logger.warn(
      { paymentId: payment.id, status: response?.status },
      "Unexpected pawaPay initiation status",
    );
    await prisma.payment.update({
      where: { id: payment.id },
      data: { nextCheckAt: soon(30_000) },
    });
  }
  return await findPayment(payment.id);
}

async function requestDeposit(input, context = {}) {
  const {
    companyId = null,
    onPlatformAccount = false,
    purpose,
    amount,
    currency,
    phoneNumber,
    provider,
    customerMessage,
    customerName = null,
    customerEmail = null,
    referenceType = null,
    referenceId = null,
    idempotencyKey = null,
    initiatedById = null,
  } = input;
  const prisma = getPrisma();
  const byKey =
    companyId && idempotencyKey
      ? { companyId_idempotencyKey: { companyId, idempotencyKey } }
      : null;

  if (byKey) {
    const existing = await prisma.payment.findUnique({ where: byKey });
    if (existing) return toPayment(existing);
  }

  let account = null;
  let client;
  if (onPlatformAccount) {
    client = pawapay.platform();
  } else {
    await limits.ensureFeature(prisma, companyId, "mobileMoneyIntegration");
    account = await prisma.pawapayAccount.findUnique({ where: { companyId } });
    if (!account) throw clients.accountUnavailable();
    client = clients.forAccount(account);
  }

  const msisdn = pawapay.normalizeMsisdn(phoneNumber);
  const message = customerMessage
    ? pawapay.customerMessage(customerMessage)
    : null;
  const amountString = amountText(amount, currency);

  let route = { provider: provider ?? null, country: null };
  if (!route.provider) {
    const predicted = await client.predictProvider(msisdn);
    if (!predicted?.provider)
      throw new AppError(
        "We couldn't tell the mobile money provider for this number",
        { statusCode: 400, code: "PAYMENT_PROVIDER_UNKNOWN" },
      );
    route = {
      provider: predicted.provider,
      country: predicted.country ?? null,
    };
  }

  if (account) {
    const conf = pawapayConf.normalizeConfiguration(account.configuration);
    route.country ??= pawapayConf.providerCountry(conf, route.provider);
    const decimals = CURRENCY_DECIMALS[currency];
    const op = pawapayConf.findOperation(conf, {
      provider: route.provider,
      currency,
      operation: "DEPOSIT",
    });
    const problem = pawapayConf.checkAmount(op, amount, decimals);
    if (problem?.code === "PAYMENT_AMOUNT_DECIMALS")
      throw new AppError(
        "This provider only accepts whole amounts in this currency",
        { statusCode: 400, code: problem.code },
      );
    if (problem)
      throw new AppError("The amount is outside this provider's limits", {
        statusCode: 400,
        code: problem.code,
        details: { min: problem.min, max: problem.max, currency },
      });
  }

  const id = randomUUID();
  let payment;
  try {
    payment = await prisma.$transaction(async (tx) => {
      const row = await tx.payment.create({
        data: {
          id,
          kind: "DEPOSIT",
          purpose,
          environment: onPlatformAccount
            ? config.platformEnvironment()
            : account.environment,
          onPlatformAccount,
          companyId,
          pawapayAccountId: account?.id ?? null,
          referenceType,
          referenceId,
          idempotencyKey,
          amountMinor: BigInt(amount),
          currency,
          country: route.country,
          provider: route.provider,
          phoneNumber: msisdn,
          customerMessage: message,
          customerName,
          customerEmail,
          initiatedById,
          submittedAt: new Date(),
          nextCheckAt: soon(),
        },
      });
      if (companyId && !onPlatformAccount)
        await writeAudit(
          tx,
          {
            companyId,
            actorUserId: initiatedById,
            action: "payments.deposit_requested",
            targetId: id,
            changes: {
              amount: { from: null, to: amount },
              currency: { from: null, to: currency },
            },
          },
          context,
        );
      return row;
    });
  } catch (err) {
    if (byKey && isUniqueViolation(err, "idempotencyKey"))
      return toPayment(
        await prisma.payment.findUniqueOrThrow({ where: byKey }),
      );
    throw err;
  }

  return await submit(payment, client, (c) =>
    c.initiateDeposit({
      depositId: id,
      amount: amountString,
      currency,
      payer: {
        type: "MMO",
        accountDetails: { phoneNumber: msisdn, provider: route.provider },
      },
      ...(message && { customerMessage: message }),
      metadata: pawapay.toMetadata({
        purpose,
        companyId,
        referenceType,
        referenceId,
      }),
    }),
  );
}

async function requestRefund(
  depositId,
  { companyId, amount, reason = null, initiatedById = null },
  context = {},
) {
  const prisma = getPrisma();
  const preview = await prisma.payment.findUnique({ where: { id: depositId } });
  const allowed =
    preview?.kind === "DEPOSIT" &&
    (companyId === undefined ||
      (preview.companyId === companyId && !preview.onPlatformAccount));
  if (!allowed) throw notFound();
  const client = await clients.forPayment(prisma, preview);

  const refund = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM payments WHERE id = ${depositId} FOR UPDATE`;
    const deposit = await tx.payment.findUniqueOrThrow({
      where: { id: depositId },
    });
    if (deposit.status !== "COMPLETED")
      throw new AppError("Only completed payments can be refunded", {
        statusCode: 409,
        code: "PAYMENT_NOT_REFUNDABLE",
      });

    const used = await tx.payment.aggregate({
      where: {
        refundOfId: depositId,
        status: { notIn: ["FAILED", "REJECTED"] },
      },
      _sum: { amountMinor: true },
    });
    const remaining = deposit.amountMinor - (used._sum.amountMinor ?? 0n);
    const value = amount === undefined ? remaining : BigInt(amount);
    if (value <= 0n || value > remaining)
      throw new AppError(
        "This refund is more than what's left on the payment",
        {
          statusCode: 409,
          code: "REFUND_EXCEEDS_PAYMENT",
          details: { remaining: Number(remaining) },
        },
      );

    const row = await tx.payment.create({
      data: {
        id: randomUUID(),
        kind: "REFUND",
        purpose: deposit.purpose,
        environment: deposit.environment,
        onPlatformAccount: deposit.onPlatformAccount,
        companyId: deposit.companyId,
        pawapayAccountId: deposit.pawapayAccountId,
        refundOfId: deposit.id,
        referenceType: deposit.referenceType,
        referenceId: deposit.referenceId,
        amountMinor: value,
        currency: deposit.currency,
        country: deposit.country,
        provider: deposit.provider,
        phoneNumber: deposit.phoneNumber,
        initiatedById,
        submittedAt: new Date(),
        nextCheckAt: soon(),
      },
    });

    if (deposit.companyId && !deposit.onPlatformAccount)
      await writeAudit(
        tx,
        {
          companyId: deposit.companyId,
          actorUserId: initiatedById,
          action: "payments.refund_requested",
          targetId: row.id,
          changes: {
            amount: { from: null, to: Number(value) },
            ...(reason && { reason: { from: null, to: reason } }),
          },
        },
        context,
      );
    return row;
  });

  await recordEvent("payment_refund_requested", {
    userId: initiatedById ?? undefined,
    context,
    target: { type: "payment", id: refund.id },
    metadata: { amount: Number(refund.amountMinor), currency: refund.currency },
  });

  return await submit(refund, client, (c) =>
    c.initiateRefund({
      refundId: refund.id,
      depositId,
      amount: amountText(refund.amountMinor, refund.currency),
      currency: refund.currency,
      metadata: pawapay.toMetadata({
        purpose: refund.purpose,
        companyId: refund.companyId,
      }),
    }),
  );
}

async function checkStatus(paymentId, { companyId } = {}) {
  const prisma = getPrisma();
  const payment = await prisma.payment.findUnique({ where: { id: paymentId } });
  if (!payment || (companyId !== undefined && payment.companyId !== companyId))
    throw notFound();
  if (states.isFinal(payment.status)) return toPayment(payment);

  const since = payment.submittedAt ?? payment.createdAt;
  await prisma.payment.update({
    where: { id: paymentId },
    data: {
      checkCount: { increment: 1 },
      nextCheckAt: states.nextCheckAt(payment.checkCount + 1, since),
    },
  });

  const client = await clients.forPayment(prisma, payment);
  const data = await client[LOOKUP[payment.kind]](paymentId);
  if (data) {
    await applyUpdate(paymentId, fromPawapay(data), "STATUS_CHECK", data);
  } else if (
    payment.status === "CREATED" &&
    Date.now() - since.getTime() > states.NOT_RECEIVED_AFTER_MS
  ) {
    await applyUpdate(
      paymentId,
      {
        status: "FAILED",
        failureReason: {
          failureCode: "NOT_RECEIVED",
          failureMessage: "pawaPay never received this request",
        },
      },
      "STATUS_CHECK",
    );
  }
  return await findPayment(paymentId);
}

async function reconcileDue({ limit = 50 } = {}) {
  const prisma = getPrisma();
  const now = new Date();
  const due = await prisma.payment.findMany({
    where: { status: { in: states.PENDING }, nextCheckAt: { lte: now } },
    orderBy: { nextCheckAt: "asc" },
    take: limit,
    select: { id: true },
  });

  let failed = 0;
  for (const { id } of due) {
    try {
      await checkStatus(id);
    } catch (err) {
      failed += 1;
      logger.warn({ err, paymentId: id }, "Payment status check failed");
    }
  }

  const unsettled = await prisma.payment.findMany({
    where: {
      status: { in: states.FINAL },
      settledAt: null,
      completedAt: { lte: new Date(now.getTime() - 10 * 60_000) },
    },
    take: 100,
    select: { id: true },
  });
  const hour = Math.floor(now.getTime() / 3_600_000);
  for (const { id } of unsettled)
    await queueSettlement(id, `settle-${id}-${hour}`);

  return { checked: due.length - failed, failed, requeued: unsettled.length };
}

function onSettled(purpose, handler) {
  settlementHandlers.set(purpose, handler);
}

async function settle(paymentId) {
  const prisma = getPrisma();
  const payment = await prisma.payment.findUnique({ where: { id: paymentId } });
  if (!payment || !states.isFinal(payment.status) || payment.settledAt)
    return { skipped: true };

  const handler = settlementHandlers.get(payment.purpose);
  if (handler) await handler(toPayment(payment));
  await prisma.payment.updateMany({
    where: { id: paymentId, settledAt: null },
    data: { settledAt: new Date() },
  });
  return { settled: true, handled: Boolean(handler) };
}

async function handleCallback({ scope, kind, body }, verify) {
  if (!kind) return { outcome: "ignored" };

  const id = body?.[ID_FIELD[kind]];
  if (typeof id !== "string" || !UUID.test(id)) return { outcome: "unknown" };

  const prisma = getPrisma();
  const payment = await prisma.payment.findUnique({ where: { id } });
  const owner = payment?.onPlatformAccount
    ? "platform"
    : payment?.pawapayAccountId;
  if (!payment || payment.kind !== kind || owner !== scope)
    return { outcome: "unknown", id };

  const check = await verify(await clients.forPayment(prisma, payment));
  if (!check.valid) {
    if (!check.signed && payment.pawapayAccountId)
      await prisma.pawapayAccount.updateMany({
        where: { id: payment.pawapayAccountId },
        data: { lastError: UNSIGNED_CALLBACKS },
      });
    return { outcome: "rejected", id, reason: check.reason };
  }

  if (payment.pawapayAccountId)
    await prisma.pawapayAccount.updateMany({
      where: { id: payment.pawapayAccountId, lastError: UNSIGNED_CALLBACKS },
      data: { lastError: null },
    });

  const result = await applyUpdate(id, fromPawapay(body), "CALLBACK", body);
  return { outcome: result.outcome, id };
}

async function listPayments({
  companyId,
  onPlatformAccount,
  page,
  limit,
  status,
  kind,
  from,
  to,
}) {
  const prisma = getPrisma();
  const where = {
    ...(companyId !== undefined && { companyId }),
    ...(onPlatformAccount !== undefined && { onPlatformAccount }),
    ...(status && { status }),
    ...(kind && { kind }),
    ...((from || to) && {
      createdAt: { ...(from && { gte: from }), ...(to && { lte: to }) },
    }),
  };
  const [rows, total] = await prisma.$transaction([
    prisma.payment.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.payment.count({ where }),
  ]);
  return { items: rows.map(toPayment), total };
}

async function getPayment(id, { companyId } = {}) {
  const payment = await getPrisma().payment.findUnique({
    where: { id },
    include: {
      events: { orderBy: { occurredAt: "asc" } },
      refunds: { orderBy: { createdAt: "asc" } },
    },
  });
  if (!payment || (companyId !== undefined && payment.companyId !== companyId))
    throw notFound();
  return { ...toPayment(payment), refunds: payment.refunds.map(toPayment) };
}

async function ledgerSummary({ from, to } = {}) {
  const rows = await getPrisma().platformLedgerEntry.groupBy({
    by: ["environment", "currency", "kind"],
    where: {
      ...((from || to) && {
        occurredAt: { ...(from && { gte: from }), ...(to && { lte: to }) },
      }),
    },
    _sum: { amountMinor: true },
    _count: { _all: true },
  });
  return rows.map((row) => ({
    environment: row.environment,
    currency: row.currency,
    kind: row.kind,
    amount: Number(row._sum.amountMinor ?? 0n),
    count: row._count._all,
  }));
}

module.exports = {
  requestDeposit,
  requestRefund,
  checkStatus,
  reconcileDue,
  handleCallback,
  applyUpdate,
  onSettled,
  settle,
  listPayments,
  getPayment,
  ledgerSummary,
};
