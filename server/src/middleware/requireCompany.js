const { AppError, ForbiddenError } = require("../errors");
const { getPrisma } = require("../lib/database");
const { uuid } = require("../utils/validators");
const {
  permissionsFor,
} = require("../modules/companies/validation/company.roles");
const {
  effectiveStatus,
  isReadOnly,
} = require("../modules/subscriptions/subscriptions.rules");
const { recordEvent } = require("../modules/security/security.service");
const clientContext = require("../utils/clientContext");

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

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

/**
 * `allowReadOnly` lets a route change data while the subscription is
 * read-only (billing, and what a business needs to fit a smaller plan).
 */
function requireCompany({ permission, allowReadOnly = false } = {}) {
  return async function companyContext(req, res, next) {
    const companyId = req.params.companyId ?? req.get("x-company-id");
    if (!uuid.safeParse(companyId).success) throw notFound();

    const member = await getPrisma().companyMember.findUnique({
      where: { companyId_userId: { companyId, userId: req.user.id } },
      select: {
        status: true,
        role: { select: { key: true } },
        company: {
          select: {
            status: true,
            subscription: {
              select: {
                status: true,
                currentPeriodEnd: true,
                cancelAtPeriodEnd: true,
              },
            },
          },
        },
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

    const subscription = effectiveStatus(member.company.subscription);
    const readOnly = isReadOnly(subscription);
    const writing = !allowReadOnly && !SAFE_METHODS.has(req.method);
    // A business created without a plan stays closed to changes until the
    // owner picks one (POST …/subscription, which allows read-only).
    if (!subscription && writing) {
      throw new AppError("Choose a plan for this business first.", {
        statusCode: 403,
        code: "SUBSCRIPTION_REQUIRED",
      });
    }
    if (readOnly && writing) {
      throw new AppError("Your plan has ended. Renew it to make changes.", {
        statusCode: 403,
        code: "SUBSCRIPTION_READ_ONLY",
        details: { status: subscription },
      });
    }

    req.company = {
      id: companyId,
      status: member.company.status,
      role: member.role.key,
      permissions,
      subscription: subscription ? { status: subscription, readOnly } : null,
    };
    req.user.companyId = companyId;
    next();
  };
}

module.exports = requireCompany;
