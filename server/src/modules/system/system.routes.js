const { Router } = require("express");
const controller = require("./system.controller");

const router = Router();

router.get("/", controller.info);

module.exports = router;
