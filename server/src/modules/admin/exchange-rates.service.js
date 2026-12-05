const { getPrisma } = require("../../lib/database");
const { AppError } = require("../../errors");
const { currenciesFor } = require("../../utils/countries");
const { writeAudit } = require("../audit/audit.service");
const { recordEvent } = require("../security/security.service");
const { approvalStep, consume } = require("./admin.approvals");

const SET_RATE = "admin.exchange_rate.set";
const include = { updatedBy: { select: { id: true, name: true } } };

const toRate = (row) => ({
  country: row.country,
  currency: row.currency,
  rate: row.rate.toString(),
  updatedBy: row.updatedBy ?? null,
  updatedAt: row.updatedAt,
});

async function list() {
  const rows = await getPrisma().exchangeRate.findMany({
    orderBy: { country: "asc" },
    include,
  });
  return rows.map(toRate);
}

/** Local units per 1 USD. Subscriptions in `currency` are priced with it. */
async function set(admin, country, body, context) {
  const { currency, rate, approvalId } = body;
  const allowed = currenciesFor(country).filter((c) => c !== "USD");
  if (!allowed.includes(currency)) {
    throw new AppError("This currency isn't used in this country", {
      statusCode: 400,
      code: "EXCHANGE_RATE_CURRENCY",
      details: { currencies: allowed },
    });
  }

  const prisma = getPrisma();
  const current = await prisma.exchangeRate.findUnique({ where: { country } });
  const payload = {
    country,
    currency,
    rate,
    updatedAt: current?.updatedAt.toISOString() ?? null,
  };
  const before = current
    ? `1 USD = ${current.rate.toString()} ${current.currency}`
    : "none";
  const pending = await approvalStep(
    admin,
    body,
    SET_RATE,
    payload,
    {
      title: "Set exchange rate",
      country,
      rate: `${before} → 1 USD = ${rate} ${currency}`,
    },
    context,
  );
  if (pending) return pending;

  const saved = await prisma.$transaction(async (tx) => {
    await consume(admin, approvalId, SET_RATE, payload, context)(tx);
    const row = await tx.exchangeRate.upsert({
      where: { country },
      create: { country, currency, rate, updatedById: admin.id },
      update: { currency, rate, updatedById: admin.id },
      include,
    });
    await writeAudit(
      tx,
      {
        companyId: null,
        actorUserId: admin.id,
        action: "exchange_rate.updated",
        targetId: country,
        changes: {
          currency: { from: current?.currency ?? null, to: currency },
          rate: { from: current?.rate.toString() ?? null, to: rate },
        },
      },
      context,
    );
    await recordEvent(
      "admin_exchange_rate_updated",
      {
        userId: admin.id,
        actorUserId: admin.id,
        context,
        target: { type: "exchange_rate", id: country },
        metadata: { country, currency },
      },
      tx,
    );
    return row;
  });
  return toRate(saved);
}

module.exports = { ACTIONS: { SET_RATE }, list, set };
