const { Router } = require("express");

const router = Router();

router.use("/", require("../modules/system/system.routes"));

module.exports = router;
