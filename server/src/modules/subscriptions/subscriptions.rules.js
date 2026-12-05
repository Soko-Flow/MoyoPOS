const { CURRENCY_DECIMALS } = require("../../utils/countries");

const DAY_MS = 24 * 60 * 60 * 1000;
const GRACE_DAYS = 7;
const REMINDER_DAYS = Object.freeze([7, 3, 1]);
const RENEW_AHEAD_DAYS = 30;
const RATE_SCALE = 1_000_000n;

const RUNNING = new Set(["TRIALING", "ACTIVE", "PAST_DUE", "INCOMPLETE"]);
const READ_ONLY = new Set(["READ_ONLY", "CANCELED"]);

const graceEndsAt = (end) =>
  end ? new Date(end.getTime() + GRACE_DAYS * DAY_MS) : null;

function effectiveStatus(sub, now = new Date()) {
  if (!sub) return null;
  const end = sub.currentPeriodEnd;
  if (!RUNNING.has(sub.status) || !end || now < end) return sub.status;
  if (sub.cancelAtPeriodEnd) return "CANCELED";
  if (now >= graceEndsAt(end)) return "READ_ONLY";
  return sub.status === "INCOMPLETE" ? "INCOMPLETE" : "PAST_DUE";
}

const isReadOnly = (status) => READ_ONLY.has(status);

const daysLeft = (end, now = new Date()) =>
  Math.max(0, Math.ceil((end.getTime() - now.getTime()) / DAY_MS));

function addPeriod(start, cycle, times = 1) {
  const months = (cycle === "YEARLY" ? 12 : 1) * times;
  const date = new Date(start);
  const day = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + months);
  const last = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0),
  ).getUTCDate();
  date.setUTCDate(Math.min(day, last));
  return date;
}

const periodPriceCents = (plan, cycle) =>
  cycle === "YEARLY" ? plan.yearlyPriceCents : plan.monthlyPriceCents;

const isFree = (plan) =>
  plan.monthlyPriceCents === 0 && (plan.yearlyPriceCents ?? 0) === 0;

const rank = (plan) => plan.monthlyPriceCents;

function prorateCents(oldCents, newCents, periodEnd, cycle, now = new Date()) {
  const remaining = periodEnd.getTime() - now.getTime();
  if (remaining <= 0 || newCents <= oldCents) return 0;
  const length =
    periodEnd.getTime() - addPeriod(periodEnd, cycle, -1).getTime();
  return Math.ceil(((newCents - oldCents) * remaining) / length);
}

function rateToMicro(rate) {
  const match = /^(\d+)(?:\.(\d{1,6})\d*)?$/.exec(String(rate));
  if (!match) throw new Error(`Invalid exchange rate: ${rate}`);
  return (
    BigInt(match[1]) * RATE_SCALE + BigInt((match[2] ?? "").padEnd(6, "0"))
  );
}

function toLocalMinor(usdCents, currency, rate) {
  if (currency === "USD") return BigInt(usdCents);
  const scale = 10n ** BigInt(CURRENCY_DECIMALS[currency]);
  const numerator = BigInt(usdCents) * rateToMicro(rate);
  const denominator = 100n * RATE_SCALE;
  return ((numerator + denominator - 1n) / denominator) * scale;
}

const minorToValue = (minor, currency) =>
  Number(minor) / 10 ** CURRENCY_DECIMALS[currency];

const reminderStageFor = (left) =>
  REMINDER_DAYS.filter((days) => left <= days).length;

module.exports = {
  DAY_MS,
  GRACE_DAYS,
  REMINDER_DAYS,
  RENEW_AHEAD_DAYS,
  graceEndsAt,
  effectiveStatus,
  isReadOnly,
  daysLeft,
  addPeriod,
  periodPriceCents,
  isFree,
  rank,
  prorateCents,
  toLocalMinor,
  minorToValue,
  reminderStageFor,
};
