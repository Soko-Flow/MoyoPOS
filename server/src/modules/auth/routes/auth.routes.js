const { Router } = require("express");
const validate = require("../../../middleware/validate");
const schema = require("../auth.schema");
const controller = require("../controllers/auth.controller");

const router = Router();

router.post("/register", validate(schema.register), controller.register);

module.exports = router;
