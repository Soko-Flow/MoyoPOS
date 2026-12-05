const { Router } = require("express");

const router = Router();

router.use("/", require("../modules/system/system.routes"));
router.use("/auth", require("../modules/auth/routes/auth.routes"));
router.use("/admin", require("../modules/admin/admin.routes"));
router.use(
  "/notifications",
  require("../modules/notifications/notifications.routes"),
);
router.use("/email", require("../modules/marketing/email.routes"));
router.use(
  "/webhooks/pawapay",
  require("../modules/payments/routes/webhooks.routes"),
);
router.use("/webhooks", require("../modules/marketing/webhooks.routes"));
router.use(
  "/companies/:companyId/payments",
  require("../modules/payments/routes/company-payments.routes"),
);
router.use(
  "/companies/:companyId/subscription",
  require("../modules/subscriptions/subscriptions.routes"),
);
router.use(
  "/companies",
  require("../modules/companies/routes/companies.routes"),
);
router.use(
  "/invitations",
  require("../modules/companies/routes/invitations.routes"),
);

router.use("/plans", require("../modules/plans/routes/plans.routes"));

module.exports = router;
