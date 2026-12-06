// Issued billing documents are kept in R2, so an invoice or a receipt stays
// exactly as it was first sent: the first copy rendered (by the email job or a
// download) is stored, and every later email or download serves those bytes.
// Without R2 (development, tests) documents are rendered each time.
const storage = require("../lib/storage");
const logger = require("../lib/logger").child({ module: "documents" });
const { renderPdf } = require("./pdf");

const ID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
// The only keys a billing email may name (its payload comes from the queue).
const KEY = new RegExp(
  `^companies/${ID}/billing/(subscriptions/${ID}/(invoice|receipt)|receipts/${ID})\\.pdf$`,
);

const keys = Object.freeze({
  /** The invoice or the receipt of a paid subscription invoice. */
  subscription: (companyId, invoiceId, which) =>
    `companies/${companyId}/billing/subscriptions/${invoiceId}/${which}.pdf`,
  /** The receipt of a completed sale payment or refund. */
  receipt: (companyId, paymentId) =>
    `companies/${companyId}/billing/receipts/${paymentId}.pdf`,
});

/**
 * The stored PDF for `key`, rendering and storing `doc` the first time.
 * R2 trouble never blocks a download or an email: the document is rendered
 * and the error logged.
 */
async function storedPdf(doc, key) {
  if (!key || !storage.isConfigured()) return await renderPdf(doc);
  if (!KEY.test(key)) throw new Error(`Not a billing document key: ${key}`);

  try {
    const existing = await storage.getObject(key);
    if (existing) return existing;
  } catch (err) {
    logger.error({ err, key }, "Could not read a stored billing document");
    return await renderPdf(doc);
  }

  const content = await renderPdf(doc);
  try {
    const { created } = await storage.putObject({
      key,
      body: content,
      contentType: "application/pdf",
      ifAbsent: true,
    });
    // Another process stored it first: serve that copy.
    if (!created) return (await storage.getObject(key)) ?? content;
  } catch (err) {
    logger.error({ err, key }, "Could not store a billing document");
  }
  return content;
}

module.exports = { KEY, keys, storedPdf };
