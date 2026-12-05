const f = require("./billing.format");

// Builds the document models (`src/documents/model.js`) from database rows.
// No database access here, so it's easy to test.

const HISTORY_COLUMNS = Object.freeze([
  "Payment method",
  "Date",
  "Amount paid",
  "Receipt number",
]);

function companyParty(company) {
  return {
    name: company.name,
    lines: [
      company.address,
      company.city,
      f.countryName(company.country),
      company.contactPhone,
      company.contactEmail,
    ].filter(Boolean),
  };
}

const zone = (company) => company.timezone || "UTC";

function planLine(invoice, timeZone) {
  const cycle = invoice.billingCycle === "YEARLY" ? "yearly" : "monthly";
  return {
    description:
      invoice.kind === "UPGRADE"
        ? `${invoice.plan.name} plan, upgrade for the rest of the period`
        : `${invoice.plan.name} plan (${cycle})`,
    ...(invoice.periodStart &&
      invoice.periodEnd && {
        detail: f.period(invoice.periodStart, invoice.periodEnd, timeZone),
      }),
  };
}

function rateNote(invoice) {
  if (invoice.currency === "USD") return [];
  return [
    `Plan price ${f.usd(invoice.amountUsdCents)} at 1 USD = ${f.formatRate(
      invoice.exchangeRate,
    )} ${invoice.currency}, the rate set by Moyo on the day of the invoice.`,
  ];
}

/**
 * A paid subscription invoice → its invoice and its receipt (the pair a
 * payment produces, like the samples). Needs `invoice.number`,
 * `payment.receiptNumber`, `invoice.plan` and the company.
 */
function subscriptionDocuments({ seller, company, invoice, payment }) {
  const tz = zone(company);
  const amount = f.money(invoice.amountMinor, invoice.currency);
  const amountCode = f.moneyWithCode(invoice.amountMinor, invoice.currency);
  const issued = f.longDate(invoice.createdAt, tz);
  const paidAt = invoice.paidAt ?? payment.completedAt ?? invoice.updatedAt;
  const paid = f.longDate(paidAt, tz);
  const billTo = companyParty(company);
  const item = {
    ...planLine(invoice, tz),
    quantity: "1",
    unitPrice: amount,
    amount,
  };
  const notes = rateNote(invoice);

  const invoiceDoc = {
    kind: "invoice",
    title: "Invoice",
    filename: `Invoice-${invoice.number}.pdf`,
    meta: [
      { label: "Invoice number", value: invoice.number },
      { label: "Date of issue", value: issued },
      { label: "Date due", value: issued },
    ],
    seller,
    billTo,
    headline: `${amountCode} due ${issued}`,
    items: [item],
    totals: [
      { label: "Subtotal", value: amount },
      { label: "Total", value: amount },
      { label: "Amount due", value: amountCode, strong: true },
    ],
    notes,
    footer: `${invoice.number} · ${amountCode} due ${issued}`,
  };

  const receiptDoc = {
    kind: "receipt",
    title: "Receipt",
    filename: `Receipt-${payment.receiptNumber}.pdf`,
    meta: [
      { label: "Invoice number", value: invoice.number },
      { label: "Receipt number", value: payment.receiptNumber },
      { label: "Date paid", value: paid },
    ],
    seller,
    billTo,
    headline: `${amount} paid on ${paid}`,
    items: [item],
    totals: [
      { label: "Subtotal", value: amount },
      { label: "Total", value: amount },
      { label: "Amount paid", value: amount, strong: true },
    ],
    notes,
    history: {
      title: "Payment history",
      columns: [...HISTORY_COLUMNS],
      rows: [
        [
          f.paymentMethod(payment.provider, payment.phoneNumber),
          paid,
          amount,
          payment.receiptNumber,
        ],
      ],
    },
    footer: `${payment.receiptNumber} · ${amount} paid on ${paid}`,
  };

  return [invoiceDoc, receiptDoc];
}

function customerParty(payment) {
  const lines = [payment.customerEmail].filter(Boolean);
  return payment.customerName || lines.length
    ? { name: payment.customerName || "Customer", lines }
    : null;
}

/** A completed sale payment, from the company to its customer. */
function saleReceipt({ company, payment }) {
  const tz = zone(company);
  const amount = f.money(payment.amountMinor, payment.currency);
  const paid = f.longDate(payment.completedAt ?? payment.updatedAt, tz);
  return {
    kind: "receipt",
    title: "Receipt",
    filename: `Receipt-${payment.receiptNumber}.pdf`,
    logo: false,
    meta: [
      { label: "Receipt number", value: payment.receiptNumber },
      { label: "Date paid", value: paid },
      { label: "Payment ID", value: payment.id },
    ],
    seller: companyParty(company),
    billTo: customerParty(payment),
    headline: `${amount} paid on ${paid}`,
    items: [
      {
        description: payment.customerMessage || `Payment to ${company.name}`,
        quantity: "1",
        unitPrice: amount,
        amount,
      },
    ],
    totals: [
      { label: "Total", value: amount },
      { label: "Amount paid", value: amount, strong: true },
    ],
    history: {
      title: "Payment history",
      columns: [...HISTORY_COLUMNS],
      rows: [
        [
          f.paymentMethod(payment.provider, payment.phoneNumber),
          paid,
          amount,
          payment.receiptNumber,
        ],
      ],
    },
    footer: `${payment.receiptNumber} · ${amount} paid on ${paid}`,
  };
}

/** A completed refund of a sale payment. */
function refundReceipt({ company, refund, deposit }) {
  const tz = zone(company);
  const amount = f.money(refund.amountMinor, refund.currency);
  const original = f.money(deposit.amountMinor, deposit.currency);
  const refunded = f.longDate(refund.completedAt ?? refund.updatedAt, tz);
  const paid = f.longDate(deposit.completedAt ?? deposit.createdAt, tz);
  return {
    kind: "refund",
    title: "Refund receipt",
    filename: `Refund-${refund.receiptNumber}.pdf`,
    logo: false,
    meta: [
      { label: "Refund number", value: refund.receiptNumber },
      ...(deposit.receiptNumber
        ? [{ label: "Original receipt", value: deposit.receiptNumber }]
        : []),
      { label: "Date refunded", value: refunded },
    ],
    seller: companyParty(company),
    billTo: customerParty(deposit),
    headline: `${amount} refunded on ${refunded}`,
    items: [
      {
        description: `Refund of the payment of ${paid}`,
        ...(deposit.customerMessage && { detail: deposit.customerMessage }),
        quantity: "1",
        unitPrice: amount,
        amount,
      },
    ],
    totals: [
      { label: "Original payment", value: original },
      { label: "Amount refunded", value: amount, strong: true },
    ],
    notes: [
      "The money goes back to the mobile money account that made the payment.",
    ],
    history: {
      title: "Refund",
      columns: ["Refunded to", "Date", "Amount", "Refund number"],
      rows: [
        [
          f.paymentMethod(refund.provider, refund.phoneNumber),
          refunded,
          amount,
          refund.receiptNumber,
        ],
      ],
    },
    footer: `${refund.receiptNumber} · ${amount} refunded on ${refunded}`,
  };
}

module.exports = {
  companyParty,
  subscriptionDocuments,
  saleReceipt,
  refundReceipt,
};
