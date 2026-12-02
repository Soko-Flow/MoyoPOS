const { Router } = require("express");
const validate = require("../../middleware/validate");
const schema = require("./files.schema");
const controller = require("./files.controller");

const router = Router();

router.post(
  "/uploads",
  validate(schema.requestUpload),
  controller.requestUpload,
);
router.post(
  "/uploads/confirm",
  validate(schema.confirmUpload),
  controller.confirmUpload,
);
router.get("/download", validate(schema.download), controller.download);

module.exports = router;
