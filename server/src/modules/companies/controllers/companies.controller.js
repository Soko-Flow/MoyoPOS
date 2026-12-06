const { ok, created, paginated } = require("../../../utils/response");
const clientContext = require("../../../utils/clientContext");
const {
  COUNTRY_INFO,
  CURRENCY_DECIMALS,
  currenciesFor,
} = require("../../../utils/countries");
const { BUSINESS_TYPES } = require("../validation/companies.schema");
const companiesService = require("../services/companies.service");
const auditService = require("../../audit/audit.service");
const subscriptions = require("../../subscriptions/services/subscriptions.service");

exports.options = async (req, res) =>
  ok(res, {
    // One free trial per owner: the create form says when it's been used.
    trialAvailable: await subscriptions.trialAvailable(req.user.id),
    countries: Object.entries(COUNTRY_INFO).map(([code, { timezones }]) => ({
      code,
      currencies: currenciesFor(code),
      timezones,
    })),
    currencies: Object.entries(CURRENCY_DECIMALS).map(([code, decimals]) => ({
      code,
      decimals,
    })),
    businessTypes: BUSINESS_TYPES,
  });

exports.list = async (req, res) =>
  ok(res, await companiesService.listCompanies(req.user.id));

exports.create = async (req, res) => {
  const company = await companiesService.createCompany(
    req.user.id,
    req.valid.body,
    clientContext(req),
  );
  return created(res, company, {
    location: `/api/v1/companies/${company.id}`,
  });
};

exports.get = async (req, res) =>
  ok(res, await companiesService.getCompany(req.company));

exports.update = async (req, res) =>
  ok(
    res,
    await companiesService.updateCompany(
      req.company,
      req.user.id,
      req.valid.body,
      clientContext(req),
    ),
  );

exports.auditLogs = async (req, res) => {
  const { page, limit } = req.valid.query;
  const { items, total } = await auditService.listAuditLogs(req.company.id, {
    page,
    limit,
  });
  return paginated(res, items, { page, limit, total });
};
