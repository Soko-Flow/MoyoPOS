const { Router } = require("express");

const router = Router();

router.use("/", require("../modules/system/system.routes"));
router.use("/auth", require("../modules/auth/routes/auth.routes"));
router.use("/admin", require("../modules/admin/admin.routes"));
router.use(
  "/notifications",
  require("../modules/notifications/notifications.routes"),
);

module.exports = router;
