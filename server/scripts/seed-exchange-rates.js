// Seeds the exchange rate of every supported country: how many units of the
// local currency make 1 USD. Subscriptions are priced in USD and paid in the
// business's currency at this rate (see Subscriptions in CLAUDE.md).
//
//   node scripts/seed-exchange-rates.js --admin admin@moyopos.com [--force] [--dry-run]
//
// --admin    a system admin's email: recorded as who set the rates.
// --force    also overwrite rates that are already set (by default only
//            missing countries are filled in, so admin changes are kept).
// --dry-run  print what would change and write nothing.
//
// Like PUT /admin/exchange-rates/:country, each change writes the
// `exchange_rate.updated` audit entry and `admin_exchange_rate_updated`, in
// one transaction per country. No approval: whoever runs this has database
// access already.

const { parseArgs } = require("node:util");
const { getPrisma, disconnectPrisma } = require("../src/lib/database");
const { email } = require("../src/utils/validators");
const { COUNTRY_INFO, currenciesFor } = require("../src/utils/countries");
const { writeAudit } = require("../src/modules/audit/audit.service");
const { recordEvent } = require("../src/modules/security/security.service");
const { ROLES } = require("../src/modules/admin/admin.roles");

// Mid-market rates for 1 USD on 2026-12-05, from fawazahmed0/currency-api,
// checked against open.er-api.com and floatrates.com (within about 1-3%).
// Update them before running in production: rates move every day.
const RATES = {
  CDF: "2278.17", // DR Congo franc
  XOF: "605.84", // West African CFA franc (pegged to the euro)
  XAF: "605.84", // Central African CFA franc (pegged to the euro)
  GHS: "11.78", // Ghanaian cedi
  KES: "130.16", // Kenyan shilling
  LSL: "17.42", // Lesotho loti (1:1 with the rand)
  LRD: "163.12", // Liberian dollar
  MWK: "1739.08", // Malawian kwacha
  MZN: "63.86", // Mozambican metical
  NGN: "1357.59", // Nigerian naira
  RWF: "1478.43", // Rwandan franc
  SLE: "23.07", // Sierra Leonean leone
  SSP: "6049.25", // South Sudanese pound
  TZS: "2680.96", // Tanzanian shilling
  UGX: "4293.50", // Ugandan shilling
  ZMW: "21.22", // Zambian kwacha
  ZWG: "26.74", // Zimbabwe gold (ZiG)
};

// One rate per country: its first local currency. (Lesotho also takes ZAR,
// but a country holds a single rate; a business there pricing in ZAR gets
// EXCHANGE_RATE_MISSING until rates per currency exist.)
const PLAN = Object.entries(COUNTRY_INFO).map(([country, info]) => {
  const currency = info.currencies[0];
  return { country, currency, rate: RATES[currency] };
});

async function main() {
  const { values } = parseArgs({
    options: {
      admin: { type: "string" },
      force: { type: "boolean", default: false },
      "dry-run": { type: "boolean", default: false },
    },
  });

  const missing = PLAN.filter((p) => !p.rate).map((p) => p.currency);
  if (missing.length) throw new Error(`No rate for ${missing.join(", ")}`);
  for (const { country, currency } of PLAN) {
    if (!currenciesFor(country).includes(currency))
      throw new Error(`${currency} isn't used in ${country}`);
  }

  const parsedEmail = email.safeParse(values.admin ?? "");
  if (!parsedEmail.success)
    throw new Error("Pass --admin, for example --admin admin@moyopos.com");

  const prisma = getPrisma();
  const admin = await prisma.user.findUnique({
    where: { email: parsedEmail.data },
    select: { id: true, status: true, role: { select: { key: true } } },
  });
  if (admin?.role?.key !== ROLES.SYSTEM_ADMIN || admin.status !== "ACTIVE")
    throw new Error(`${parsedEmail.data} isn't an active system admin`);

  const current = new Map(
    (await prisma.exchangeRate.findMany()).map((row) => [row.country, row]),
  );
  const context = { userAgent: "scripts/seed-exchange-rates.js" };
  let changed = 0;

  for (const { country, currency, rate } of PLAN) {
    const before = current.get(country);
    // Compare as numbers: the database returns 4293.5 for "4293.50".
    const same =
      before?.currency === currency && Number(before.rate) === Number(rate);
    const label = `${country}: 1 USD = ${rate} ${currency}`;

    if (same) {
      console.warn(`${label} (unchanged)`);
      continue;
    }
    if (before && !values.force) {
      console.warn(
        `${country}: kept 1 USD = ${before.rate.toString()} ${before.currency} (use --force to set ${rate})`,
      );
      continue;
    }
    if (values["dry-run"]) {
      console.warn(`${label} (would ${before ? "update" : "create"})`);
      changed++;
      continue;
    }

    await prisma.$transaction(async (tx) => {
      await tx.exchangeRate.upsert({
        where: { country },
        create: { country, currency, rate, updatedById: admin.id },
        update: { currency, rate, updatedById: admin.id },
      });
      await writeAudit(
        tx,
        {
          companyId: null,
          actorUserId: admin.id,
          action: "exchange_rate.updated",
          targetId: country,
          changes: {
            currency: { from: before?.currency ?? null, to: currency },
            rate: { from: before?.rate.toString() ?? null, to: rate },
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
    });
    console.warn(`${label} (${before ? "updated" : "created"})`);
    changed++;
  }

  console.warn(
    `${values["dry-run"] ? "Would change" : "Changed"} ${changed} of ${PLAN.length} countries.`,
  );
}

main()
  .catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  })
  .finally(disconnectPrisma);
