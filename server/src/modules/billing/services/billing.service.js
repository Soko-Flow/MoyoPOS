const { getPrisma } = require("../../../lib/database");
const logger = require("../../../lib/logger").child({ module: "billing" });
const { AppError } = require("../../../errors");
const { isUniqueViolation } = require("../../../lib/prismaErrors");
const { enqueue } = require("../../../queues");
const JOB_NAMES = require("../../../queues/jobNames");
const { keys, storedPdf } = require("../../../documents/store");
const payments = require("../../payments/services/payments.service");
const { COMPANY_ROLES } = require("../../companies/validation/company.roles");
const config = require("../billing.config");
const f = require("../billing.format");
const documents = require("../billing.documents");

const companySelect = Object.freeze({
  id: true,
  name: true,
  address: true,
  city: true,
  country: true,
  timezone: true,
  contactPhone: true,
  contactEmail: true,
});

const invoiceNotFound = () =>
  new AppError("Invoice not found", {
    statusCode: 404,
    code: "INVOICE_NOT_FOUND",
  });
const paymentNotFound = () =>
  new AppError("Payment not found", {
    statusCode: 404,
    code: "PAYMENT_NOT_FOUND",
  });

// ---------------------------------------------------------------------------
// Numbers
// ---------------------------------------------------------------------------

/** The company's next invoice number: `<8 letters>-0001`, `-0002`, … */
async function nextInvoiceNumber(tx, companyId) {
  const [row] = await tx.$queryRaw`
    UPDATE companies
    SET "invoiceSeq" = "invoiceSeq" + 1,
        "invoicePrefix" = COALESCE("invoicePrefix", ${f.invoicePrefix()})
    WHERE id = ${companyId}
    RETURNING "invoicePrefix", "invoiceSeq"`;
  return f.invoiceNumber(row.invoicePrefix, row.invoiceSeq);
}

/**
 * Gives a paid subscription invoice its number and its payment a receipt
 * number, once. Runs inside the transaction that marks the invoice paid (and
 * lazily for invoices paid before numbering existed).
 */
async function numberSubscriptionInvoice(tx, invoiceId) {
  const [locked] = await tx.$queryRaw`
    SELECT id, "companyId", number, "paymentId"
    FROM subscription_invoices WHERE id = ${invoiceId} FOR UPDATE`;
  if (!locked) return;
  if (!locked.number)
    await tx.subscriptionInvoice.update({
      where: { id: invoiceId },
      data: { number: await nextInvoiceNumber(tx, locked.companyId) },
    });
  if (locked.paymentId)
    await tx.payment.updateMany({
      where: { id: locked.paymentId, receiptNumber: null },
      data: { receiptNumber: f.receiptNumber() },
    });
}

/** Sets a receipt number on a payment if it has none, retrying a clash. */
async function ensureReceiptNumber(paymentId) {
  const prisma = getPrisma();
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      await prisma.payment.updateMany({
        where: { id: paymentId, receiptNumber: null },
        data: { receiptNumber: f.receiptNumber() },
      });
      return;
    } catch (err) {
      if (!isUniqueViolation(err, "receiptNumber")) throw err;
    }
  }
  throw new Error("Could not pick a unique receipt number");
}

// ---------------------------------------------------------------------------
// Emails
// ---------------------------------------------------------------------------

async function queueDocuments(to, variables, jobId) {
  try {
    await enqueue(
      "email",
      JOB_NAMES.EMAIL.SEND,
      { template: "billing-document", to, variables },
      { jobId, removeOnComplete: true, removeOnFail: true },
    );
    return true;
  } catch (err) {
    logger.error({ err, jobId }, "Could not queue a billing email");
    return false;
  }
}

/** Active owners, plus the company's contact email when it's someone else. */
async function billingRecipients(prisma, company) {
  const owners = await prisma.companyMember.findMany({
    where: {
      companyId: company.id,
      status: "ACTIVE",
      role: { key: COMPANY_ROLES.OWNER },
    },
    select: { user: { select: { name: true, email: true } } },
    orderBy: { createdAt: "asc" },
  });
  const recipients = owners.map(({ user }) => user);
  const contact = company.contactEmail?.toLowerCase();
  if (contact && !recipients.some((r) => r.email.toLowerCase() === contact))
    recipients.push({ name: company.name, email: company.contactEmail });
  return recipients;
}

async function loadPaidInvoice(prisma, where) {
  return await prisma.subscriptionInvoice.findFirst({
    where,
    include: {
      plan: { select: { name: true } },
      payment: true,
      company: { select: companySelect },
    },
  });
}

/**
 * Emails the invoice and the receipt of a paid subscription invoice to the
 * company's owners. Best effort: returns `{ queued }` and never throws.
 * `queued: false` with `reason: "not_configured"` until the seller is set.
 */
async function sendSubscriptionDocuments(invoiceId) {
  try {
    const seller = config.seller();
    if (!seller) {
      logger.warn(
        { invoiceId },
        "BILLING_SELLER_NAME isn't set; no invoice or receipt was sent",
      );
      return { queued: 0, reason: "not_configured" };
    }
    const prisma = getPrisma();
    const invoice = await loadPaidInvoice(prisma, { id: invoiceId });
    if (
      invoice?.status !== "PAID" ||
      !invoice.number ||
      !invoice.payment?.receiptNumber
    )
      return { queued: 0 };

    const docs = documents.subscriptionDocuments({
      seller,
      company: invoice.company,
      invoice,
      payment: invoice.payment,
    });
    const recipients = await billingRecipients(prisma, invoice.company);
    let queued = 0;
    for (const [i, person] of recipients.entries()) {
      const ok = await queueDocuments(
        person.email,
        {
          name: person.name,
          subject: `Your Moyo receipt [#${invoice.payment.receiptNumber}]`,
          intro: [
            `Thank you for paying for the ${invoice.plan.name} plan for ${invoice.company.name}.`,
            "Your invoice and receipt are attached. You can also download them from Billing in Moyo.",
          ],
          documents: docs,
          storageKeys: [
            keys.subscription(invoice.companyId, invoice.id, "invoice"),
            keys.subscription(invoice.companyId, invoice.id, "receipt"),
          ],
        },
        `billing-${invoice.id}-${i}`,
      );
      if (ok) queued++;
    }
    return { queued };
  } catch (err) {
    logger.error({ err, invoiceId }, "Could not send the invoice and receipt");
    return { queued: 0, reason: "error" };
  }
}

function loadSalePayment(prisma, where) {
  return prisma.payment.findFirst({
    where: { ...where, onPlatformAccount: false, purpose: "SALE" },
    include: { company: { select: companySelect }, refundOf: true },
  });
}

/**
 * Settle handler for sale payments: numbers a completed deposit or refund and
 * emails the receipt to the customer when the cashier gave their email.
 */
async function onSaleSettled(payment) {
  if (payment.status !== "COMPLETED") return;
  if (payment.kind !== "DEPOSIT" && payment.kind !== "REFUND") return;
  try {
    await ensureReceiptNumber(payment.id);
    const prisma = getPrisma();
    const row = await loadSalePayment(prisma, { id: payment.id });
    if (!row?.company) return;

    if (row.kind === "DEPOSIT") {
      if (!row.customerEmail) return;
      await queueDocuments(
        row.customerEmail,
        {
          name: row.customerName || "there",
          subject: `Your receipt from ${row.company.name} [#${row.receiptNumber}]`,
          intro: [`Thank you for your payment to ${row.company.name}.`],
          documents: [
            documents.saleReceipt({ company: row.company, payment: row }),
          ],
          storageKeys: [keys.receipt(row.companyId, row.id)],
        },
        `receipt-${row.id}`,
      );
      return;
    }

    const deposit = row.refundOf;
    if (!deposit?.customerEmail) return;
    await queueDocuments(
      deposit.customerEmail,
      {
        name: deposit.customerName || "there",
        subject: `Your refund from ${row.company.name} [#${row.receiptNumber}]`,
        intro: [`${row.company.name} refunded part or all of your payment.`],
        documents: [
          documents.refundReceipt({
            company: row.company,
            refund: row,
            deposit,
          }),
        ],
        storageKeys: [keys.receipt(row.companyId, row.id)],
      },
      `receipt-${row.id}`,
    );
  } catch (err) {
    logger.error({ err, paymentId: payment.id }, "Could not send a receipt");
  }
}

payments.onSettled("SALE", onSaleSettled);

// ---------------------------------------------------------------------------
// Downloads
// ---------------------------------------------------------------------------

const pdfFile = async (doc, key) => ({
  filename: doc.filename,
  contentType: "application/pdf",
  content: await storedPdf(doc, key),
});

/** `which`: "invoice" or "receipt" of a paid subscription invoice. */
async function subscriptionDocument(companyId, invoiceId, which) {
  const seller = config.ensureSeller();
  const prisma = getPrisma();
  const found = await prisma.subscriptionInvoice.findFirst({
    where: { id: invoiceId, companyId },
    select: { id: true, status: true, number: true, paymentId: true },
  });
  if (!found) throw invoiceNotFound();
  if (found.status !== "PAID" || !found.paymentId)
    throw new AppError("This invoice hasn't been paid", {
      statusCode: 409,
      code: "INVOICE_NOT_PAID",
    });
  await prisma.$transaction((tx) => numberSubscriptionInvoice(tx, found.id));

  const invoice = await loadPaidInvoice(prisma, { id: found.id });
  const [invoiceDoc, receiptDoc] = documents.subscriptionDocuments({
    seller,
    company: invoice.company,
    invoice,
    payment: invoice.payment,
  });
  return await pdfFile(
    which === "receipt" ? receiptDoc : invoiceDoc,
    keys.subscription(companyId, found.id, which),
  );
}

/** The receipt of a completed sale payment, or of a completed refund. */
async function paymentReceipt(companyId, paymentId) {
  const prisma = getPrisma();
  const found = await loadSalePayment(prisma, { id: paymentId, companyId });
  if (!found) throw paymentNotFound();
  if (found.status !== "COMPLETED" || found.kind === "PAYOUT")
    throw new AppError("Only completed payments have a receipt", {
      statusCode: 409,
      code: "RECEIPT_NOT_AVAILABLE",
    });
  await ensureReceiptNumber(found.id);
  const row = await loadSalePayment(prisma, { id: found.id });
  return await pdfFile(
    row.kind === "REFUND"
      ? documents.refundReceipt({
          company: row.company,
          refund: row,
          deposit: row.refundOf,
        })
      : documents.saleReceipt({ company: row.company, payment: row }),
    keys.receipt(companyId, row.id),
  );
}

module.exports = {
  numberSubscriptionInvoice,
  ensureReceiptNumber,
  sendSubscriptionDocuments,
  onSaleSettled,
  subscriptionDocument,
  paymentReceipt,
};
