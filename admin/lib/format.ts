const dateTime = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "short",
});
const dateOnly = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : dateTime.format(date);
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : dateOnly.format(date);
}

export function formatNumber(value: number | null | undefined): string {
  return value === null || value === undefined
    ? "—"
    : new Intl.NumberFormat().format(value);
}

export function formatUsd(dollars: number | null | undefined): string {
  if (dollars === null || dollars === undefined) return "—";
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency: "USD",
  }).format(dollars);
}

/** Minor units → "1,500.00 CDF" with the currency's decimals. */
export function formatMinor(
  amount: number,
  currency: string,
  decimals = 2,
): string {
  const value = amount / 10 ** decimals;
  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency,
      currencyDisplay: "code",
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    }).format(value);
  } catch {
    return `${value.toFixed(decimals)} ${currency}`;
  }
}

/** Decimals Moyo uses per currency (server `CURRENCY_DECIMALS`). */
export const CURRENCY_DECIMALS: Record<string, number> = {
  USD: 2,
  CDF: 2,
  XOF: 0,
  XAF: 0,
  GHS: 2,
  KES: 2,
  LSL: 2,
  ZAR: 2,
  LRD: 2,
  MWK: 2,
  MZN: 2,
  NGN: 2,
  RWF: 0,
  SLE: 2,
  SSP: 2,
  TZS: 2,
  UGX: 0,
  ZMW: 2,
  ZWG: 2,
};

export const formatMoney = (amount: number, currency: string) =>
  formatMinor(amount, currency, CURRENCY_DECIMALS[currency] ?? 2);

let regionNames: Intl.DisplayNames | null = null;
export function countryName(code: string | null | undefined): string {
  if (!code) return "—";
  try {
    regionNames ??= new Intl.DisplayNames(["en"], { type: "region" });
    return regionNames.of(code) ?? code;
  } catch {
    return code;
  }
}

/** "SYSTEM_ADMIN" → "System admin". */
export function humanize(value: string | null | undefined): string {
  if (!value) return "—";
  const text = value.replace(/[_.]+/g, " ").toLowerCase().trim();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** For <input type="datetime-local">: local time without seconds. */
export function toLocalInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** A local datetime-local value → ISO with offset, or undefined. */
export function fromLocalInput(value: string): string | undefined {
  if (!value) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

/** A date input (yyyy-mm-dd) → start or end of that local day, as ISO. */
export function dayBound(value: string, end: boolean): string | undefined {
  if (!value) return undefined;
  const date = new Date(`${value}T${end ? "23:59:59.999" : "00:00:00"}`);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

export const shortId = (id: string | null | undefined) =>
  id ? id.slice(0, 8) : "—";
