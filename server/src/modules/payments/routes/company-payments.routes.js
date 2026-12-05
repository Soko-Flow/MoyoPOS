const { Router } = require("express");
const validate = require("../../../middleware/validate");
const authenticate = require("../../../middleware/authenticate");
const requireCompany = require("../../../middleware/requireCompany");
const requireRecentAuth = require("../../../middleware/requireRecentAuth");
const { userLimiter } = require("../../../middleware/security");
const { PERMISSIONS } = require("../../companies/validation/company.roles");
const schema = require("../validations/payments.schema");
const controller = require("../controllers/company-payments.controller");

const router = Router({ mergeParams: true });

router.use(authenticate, userLimiter);

const settings = requireCompany({ permission: PERMISSIONS.COMPANY_SETTINGS });
const view = requireCompany({ permission: PERMISSIONS.PAYMENTS_VIEW });
const collect = requireCompany({
  permission: [PERMISSIONS.SALES_CREATE, PERMISSIONS.PAYMENTS_VIEW],
});

router.get(
  "/account",
  settings,
  validate(schema.account),
  controller.getAccount,
);
router.put(
  "/account",
  settings,
  requireRecentAuth(),
  validate(schema.connectAccount),
  controller.connectAccount,
);
router.patch(
  "/account",
  settings,
  requireRecentAuth(),
  validate(schema.updateAccount),
  controller.updateAccount,
);
router.post(
  "/account/test",
  settings,
  validate(schema.account),
  controller.testAccount,
);
router.get(
  "/account/configuration",
  collect,
  validate(schema.account),
  controller.configuration,
);
router.get(
  "/account/availability",
  collect,
  validate(schema.availability),
  controller.availability,
);
router.get(
  "/account/wallets",
  settings,
  validate(schema.wallets),
  controller.wallets,
);
router.delete(
  "/account",
  settings,
  requireRecentAuth(),
  validate(schema.account),
  controller.disconnectAccount,
);

router.get("/", view, validate(schema.listPayments), controller.list);
router.post(
  "/deposits",
  requireCompany({ permission: PERMISSIONS.SALES_CREATE }),
  validate(schema.deposit),
  controller.deposit,
);
router.get("/:paymentId", view, validate(schema.paymentParams), controller.get);
router.get(
  "/:paymentId/receipt.pdf",
  view,
  validate(schema.paymentParams),
  controller.receipt,
);
router.post(
  "/:paymentId/check",
  // Checking a payment that already exists works even when read-only.
  requireCompany({
    permission: PERMISSIONS.PAYMENTS_VIEW,
    allowReadOnly: true,
  }),
  validate(schema.paymentParams),
  controller.check,
);
router.post(
  "/:paymentId/refunds",
  requireCompany({ permission: PERMISSIONS.SALES_REFUND }),
  requireRecentAuth(),
  validate(schema.refund),
  controller.refund,
);

module.exports = router;
