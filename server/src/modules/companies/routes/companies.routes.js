const { Router } = require("express");
const validate = require("../../../middleware/validate");
const authenticate = require("../../../middleware/authenticate");
const requireCompany = require("../../../middleware/requireCompany");
const requireRecentAuth = require("../../../middleware/requireRecentAuth");
const { userLimiter } = require("../../../middleware/security");
const { PERMISSIONS } = require("../validation/company.roles");
const schema = require("../validation/companies.schema");
const controller = require("../controllers/companies.controller");
const establishments = require("../controllers/establishments.controller");
const membersSchema = require("../validation/members.schema");
const members = require("../controllers/members.controller");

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
  // Stays open when read-only, so a location can be closed to fit a plan.
  requireCompany({
    permission: PERMISSIONS.ESTABLISHMENTS_MANAGE,
    allowReadOnly: true,
  }),
  validate(schema.updateEstablishment),
  establishments.update,
);

// A member's own profile and PIN stay editable when the plan is read-only.
const member = requireCompany({
  permission: PERMISSIONS.COMPANY_VIEW,
  allowReadOnly: true,
});

router.get(
  "/:companyId/me",
  member,
  validate(membersSchema.myMembership),
  members.mine,
);
router.patch(
  "/:companyId/me",
  member,
  validate(membersSchema.updateMyMembership),
  members.updateMine,
);
router.put(
  "/:companyId/me/pin",
  member,
  requireRecentAuth(),
  validate(membersSchema.setMyPin),
  members.setMyPin,
);
router.get(
  "/:companyId/me/activity",
  member,
  validate(membersSchema.myActivity),
  members.myActivity,
);

const manageMembers = requireCompany({
  permission: PERMISSIONS.MEMBERS_MANAGE,
});
// Removing people stays possible when read-only, to fit a smaller plan.
const removeMembers = requireCompany({
  permission: PERMISSIONS.MEMBERS_MANAGE,
  allowReadOnly: true,
});

router.get(
  "/:companyId/members",
  manageMembers,
  validate(membersSchema.listMembers),
  members.list,
);
router.patch(
  "/:companyId/members/:memberId",
  manageMembers,
  requireRecentAuth(),
  validate(membersSchema.updateMember),
  members.update,
);
router.delete(
  "/:companyId/members/:memberId",
  removeMembers,
  requireRecentAuth(),
  validate(membersSchema.member),
  members.remove,
);

router.get(
  "/:companyId/invitations",
  manageMembers,
  validate(membersSchema.listInvitations),
  members.listInvitations,
);
router.post(
  "/:companyId/invitations",
  manageMembers,
  requireRecentAuth(),
  validate(membersSchema.createInvitation),
  members.invite,
);
router.post(
  "/:companyId/invitations/:invitationId/resend",
  manageMembers,
  requireRecentAuth(),
  validate(membersSchema.invitation),
  members.resendInvitation,
);
router.delete(
  "/:companyId/invitations/:invitationId",
  removeMembers,
  validate(membersSchema.invitation),
  members.cancelInvitation,
);

module.exports = router;
