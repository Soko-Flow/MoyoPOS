const { Router } = require("express");
const validate = require("../../../middleware/validate");
const authenticate = require("../../../middleware/authenticate");
const requireCompany = require("../../../middleware/requireCompany");
const { userLimiter } = require("../../../middleware/security");
const { PERMISSIONS } = require("../validation/company.roles");
const schema = require("../validation/companies.schema");
const controller = require("../controllers/companies.controller");

const router = Router();

router.use(authenticate, userLimiter);

router.get("/options", controller.options);
router.get("/", controller.list);
router.post("/", validate(schema.create), controller.create);
router.get(
  "/:companyId",
  requireCompany({ permission: PERMISSIONS.COMPANY_VIEW }),
  validate(schema.companyParams),
  controller.get,
);

module.exports = router;
