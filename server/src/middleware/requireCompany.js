const { AppError, ForbiddenError } = require("../errors");
const { getPrisma } = require("../lib/database");
const { uuid } = require("../utils/validators");
const {
  permissionsFor,
} = require("../modules/companies/validation/company.roles");
const { recordEvent } = require("../modules/security/security.service");
const clientContext = require("../utils/clientContext");

const notFound = () =>
  new AppError("Company not found", {
    statusCode: 404,
    code: "COMPANY_NOT_FOUND",
  });

const denied = (req, companyId, required) =>
  recordEvent("authz_fail", {
    userId: req.user.id,
    context: clientContext(req),
    target: { type: "company", id: companyId },
    metadata: { path: req.originalUrl.split("?")[0], required },
  });

function requireCompany({ permission } = {}) {
  return async function companyContext(req, res, next) {
    const companyId = req.params.companyId ?? req.get("x-company-id");
    if (!uuid.safeParse(companyId).success) throw notFound();

    const member = await getPrisma().companyMember.findUnique({
      where: { companyId_userId: { companyId, userId: req.user.id } },
      select: {
        status: true,
        role: { select: { key: true } },
        company: { select: { status: true } },
      },
    });

    if (!member || member.status !== "ACTIVE") {
      await denied(req, companyId, "COMPANY_MEMBER");
      throw notFound();
    }

    if (member.company.status === "SUSPENDED") {
      throw new AppError("This company is suspended", {
        statusCode: 403,
        code: "COMPANY_SUSPENDED",
      });
    }

    const permissions = permissionsFor(member.role.key);
    const required = [].concat(permission ?? []);
    if (required.length && !required.some((p) => permissions.includes(p))) {
      await denied(req, companyId, required.join("|"));
      throw new ForbiddenError();
    }

    req.company = {
      id: companyId,
      status: member.company.status,
      role: member.role.key,
      permissions,
    };
    req.user.companyId = companyId;
    next();
  };
}

module.exports = requireCompany;
