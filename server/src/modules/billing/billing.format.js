const { randomInt } = require("node:crypto");
const { CURRENCY_DECIMALS } = require("../../utils/countries");

const regions = new Intl.DisplayNames(["en"], { type: "region" });

/** `minor` in the currency's smallest unit → "$20.00", "CDF 57,000.00". */
function money(minor, currency) {
  const decimals = CURRENCY_DECIMALS[currency] ?? 2;
  const value = Number(BigInt(minor)) / 10 ** decimals;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value);
}

/** Adds the code when the symbol doesn't show it: "$20.00 USD". */
function moneyWithCode(minor, currency) {
  const text = money(minor, currency);
  return text.includes(currency) ? text : `${text} ${currency}`;
}

const usd = (cents) => money(cents, "USD");

function formatRate(rate) {
  return Number(rate).toLocaleString("en-US", { maximumFractionDigits: 6 });
}

/** "December 2, 2026" in the company's time zone. */
function longDate(date, timeZone = "UTC") {
  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "long",
    timeZone,
  }).format(date);
}

const shortDate = (date, timeZone = "UTC") =>
  new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone,
  }).format(date);

/** "Dec 2, 2026–Jan 2, 2027" */
const period = (start, end, timeZone) =>
  `${shortDate(start, timeZone)}–${shortDate(end, timeZone)}`;

function countryName(code) {
  try {
    return regions.of(code) ?? code;
  } catch {
    return code;
  }
}

const PROVIDERS = [
  ["MTN_MOMO", "MTN MoMo"],
  ["AIRTEL", "Airtel Money"],
  ["ORANGE", "Orange Money"],
  ["VODACOM_MPESA", "M-Pesa"],
  ["MPESA", "M-Pesa"],
  ["MOOV", "Moov Money"],
  ["WAVE", "Wave"],
  ["FREE", "Free Money"],
  ["TIGO", "Tigo Pesa"],
  ["HALOTEL", "HaloPesa"],
  ["ZAMTEL", "Zamtel Kwacha"],
];

/** "MTN_MOMO_RWA" → "MTN MoMo"; unknown codes become "Some Provider". */
function providerName(code) {
  if (!code) return "Mobile money";
  const known = PROVIDERS.find(([prefix]) => code.startsWith(`${prefix}_`));
  if (known) return known[1];
  return code
    .replace(/_[A-Z]{3}$/, "")
    .split("_")
    .map((w) => w.charAt(0) + w.slice(1).toLowerCase())
    .join(" ");
}

/** "MTN MoMo - 8833": the provider and the last 4 digits of the number. */
function paymentMethod(provider, phoneNumber) {
  const digits = String(phoneNumber ?? "").replace(/\D/g, "");
  const name = providerName(provider);
  return digits.length >= 4 ? `${name} - ${digits.slice(-4)}` : name;
}

// No I, L, O or U, so a number read aloud or typed isn't misread.
const PREFIX_LETTERS = "ABCDEFGHJKMNPQRSTVWXYZ";

const invoicePrefix = () =>
  Array.from(
    { length: 8 },
    () => PREFIX_LETTERS[randomInt(PREFIX_LETTERS.length)],
  ).join("");

const invoiceNumber = (prefix, seq) =>
  `${prefix}-${String(seq).padStart(4, "0")}`;

/** "2272-1113-7327" */
const receiptNumber = () =>
  Array.from({ length: 3 }, () =>
    String(randomInt(10_000)).padStart(4, "0"),
  ).join("-");

module.exports = {
  money,
  moneyWithCode,
  usd,
  formatRate,
  longDate,
  shortDate,
  period,
  countryName,
  providerName,
  paymentMethod,
  invoicePrefix,
  invoiceNumber,
  receiptNumber,
};
