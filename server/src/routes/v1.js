const { Router } = require("express");
const { userLimiter } = require("../middleware/security");

const router = Router();

router.use("/", require("../modules/system/system.routes"));
router.use("/auth", require("../modules/auth/routes/auth.routes"));
router.use(
  "/files",
  //   authenticate,
  userLimiter,
  require("../modules/files/files.routes"),
);

module.exports = router;
