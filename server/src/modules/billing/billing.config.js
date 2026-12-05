const env = require("../../config/env");
const { AppError } = require("../../errors");

/** Moyo as the seller on subscription documents, or null until it's set. */
function seller() {
  if (!env.BILLING_SELLER_NAME) return null;
  const address = (env.BILLING_SELLER_ADDRESS ?? "")
    .split("|")
    .map((l) => l.trim())
    .filter(Boolean);
  return {
    name: env.BILLING_SELLER_NAME.trim(),
    lines: [
      ...address,
      env.BILLING_SELLER_PHONE,
      env.BILLING_SELLER_EMAIL,
      env.BILLING_SELLER_TAX_ID && `Tax ID ${env.BILLING_SELLER_TAX_ID}`,
    ].filter(Boolean),
  };
}

function ensureSeller() {
  const found = seller();
  if (!found)
    throw new AppError("Invoices aren't set up yet", {
      statusCode: 503,
      code: "BILLING_NOT_CONFIGURED",
      details: { missing: ["BILLING_SELLER_NAME"] },
    });
  return found;
}

module.exports = { seller, ensureSeller };
