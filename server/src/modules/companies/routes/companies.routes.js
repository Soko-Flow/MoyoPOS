const { Router } = require("express");
const validate = require("../../../middleware/validate");
const authenticate = require("../../../middleware/authenticate");
const requireCompany = require("../../../middleware/requireCompany");
const { userLimiter } = require("../../../middleware/security");
const { PERMISSIONS } = require("../validation/company.roles");
const schema = require("../validation/companies.schema");
const controller = require("../controllers/companies.controller");
const establishments = require("../controllers/establishments.controller");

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
router.patch(
  "/:companyId",
  requireCompany({ permission: PERMISSIONS.COMPANY_SETTINGS }),
  validate(schema.update),
  controller.update,
);
router.get(
  "/:companyId/audit-logs",
  requireCompany({ permission: PERMISSIONS.AUDIT_VIEW }),
  validate(schema.auditLogs),
  controller.auditLogs,
);

router.get(
  "/:companyId/establishments",
  requireCompany({ permission: PERMISSIONS.COMPANY_VIEW }),
  validate(schema.listEstablishments),
  establishments.list,
);
router.post(
  "/:companyId/establishments",
  requireCompany({ permission: PERMISSIONS.ESTABLISHMENTS_MANAGE }),
  validate(schema.createEstablishment),
  establishments.create,
);
router.get(
  "/:companyId/establishments/:establishmentId",
  requireCompany({ permission: PERMISSIONS.COMPANY_VIEW }),
  validate(schema.establishmentParams),
  establishments.get,
);
router.patch(
  "/:companyId/establishments/:establishmentId",
  requireCompany({ permission: PERMISSIONS.ESTABLISHMENTS_MANAGE }),
  validate(schema.updateEstablishment),
  establishments.update,
);

module.exports = router;
