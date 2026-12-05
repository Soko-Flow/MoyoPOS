const { Router } = require("express");
const validate = require("../../middleware/validate");
const authenticate = require("../../middleware/authenticate");
const requireCompany = require("../../middleware/requireCompany");
const requireRecentAuth = require("../../middleware/requireRecentAuth");
const { userLimiter } = require("../../middleware/security");
const { PERMISSIONS } = require("../companies/validation/company.roles");
const schema = require("./subscriptions.schema");
const controller = require("./subscriptions.controller");

const router = Router({ mergeParams: true });

router.use(authenticate, userLimiter);

const view = requireCompany({
  permission: PERMISSIONS.COMPANY_VIEW,
  allowReadOnly: true,
});
const billing = requireCompany({
  permission: PERMISSIONS.BILLING_MANAGE,
  allowReadOnly: true,
});

router.get("/", view, validate(schema.params), controller.get);
router.get("/quote", billing, validate(schema.quote), controller.quote);
router.post(
  "/checkout",
  billing,
  validate(schema.checkout),
  controller.checkout,
);
router.post("/upgrade", billing, validate(schema.upgrade), controller.upgrade);
router.put(
  "/plan",
  billing,
  requireRecentAuth(),
  validate(schema.changePlan),
  controller.changePlan,
);
router.delete(
  "/scheduled-change",
  billing,
  validate(schema.params),
  controller.cancelScheduledChange,
);
router.post(
  "/cancel",
  billing,
  requireRecentAuth(),
  validate(schema.params),
  controller.cancel,
);
router.post("/resume", billing, validate(schema.params), controller.resume);
router.get(
  "/invoices",
  billing,
  validate(schema.listInvoices),
  controller.listInvoices,
);
router.get(
  "/invoices/:invoiceId",
  billing,
  validate(schema.invoice),
  controller.getInvoice,
);
router.get(
  "/invoices/:invoiceId/invoice.pdf",
  billing,
  validate(schema.invoice),
  controller.invoicePdf,
);
router.get(
  "/invoices/:invoiceId/receipt.pdf",
  billing,
  validate(schema.invoice),
  controller.receiptPdf,
);
router.post(
  "/invoices/:invoiceId/check",
  billing,
  validate(schema.invoice),
  controller.checkInvoice,
);

module.exports = router;
