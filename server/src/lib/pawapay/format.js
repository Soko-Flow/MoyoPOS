const AMOUNT = /^(0|[1-9]\d{0,17})(\.\d{0,3}[1-9])?$/;

function formatAmount(value) {
  let text;
  if (typeof value === "string") text = value.trim();
  else if (typeof value === "bigint" || Number.isSafeInteger(value))
    text = String(value);
  else if (
    value &&
    typeof value !== "number" &&
    typeof value.toFixed === "function"
  )
    text = value.toFixed();
  else
    throw new RangeError("Amounts must be a string, an integer or a Decimal");

  if (text.includes(".")) text = text.replace(/0+$/, "").replace(/\.$/, "");
  if (!AMOUNT.test(text) || text.length > 23 || text === "0")
    throw new RangeError(`Invalid pawaPay amount: ${String(value)}`);
  return text;
}

function minorToAmount(minor, decimals) {
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 4)
    throw new RangeError("decimals must be 0 to 4");
  const digits = BigInt(minor).toString();
  if (digits.startsWith("-")) throw new RangeError("Amounts can't be negative");
  if (decimals === 0) return formatAmount(digits);
  const padded = digits.padStart(decimals + 1, "0");
  return formatAmount(
    `${padded.slice(0, -decimals)}.${padded.slice(-decimals)}`,
  );
}

function customerMessage(text) {
  const clean = String(text)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 22)
    .trim();
  if (clean.length < 4)
    throw new RangeError(
      "customerMessage needs 4 to 22 letters, digits or spaces",
    );
  return clean;
}

function toMetadata(fields) {
  const entries = Object.entries(fields ?? {}).filter(
    ([, value]) => value !== undefined && value !== null,
  );
  if (entries.length > 10)
    throw new RangeError("pawaPay accepts at most 10 metadata fields");
  return entries.map(([key, value]) => ({ [key]: String(value) }));
}

function normalizeMsisdn(phone) {
  const digits = String(phone)
    .replace(/[\s().-]/g, "")
    .replace(/^(\+|00)/, "");
  if (!/^[1-9]\d{7,14}$/.test(digits))
    throw new RangeError("Phone numbers need the country code and digits only");
  return digits;
}

module.exports = {
  formatAmount,
  minorToAmount,
  customerMessage,
  toMetadata,
  normalizeMsisdn,
};
