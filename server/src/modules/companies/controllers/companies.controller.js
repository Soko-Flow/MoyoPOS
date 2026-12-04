const { ok, created } = require("../../../utils/response");
const {
  COUNTRY_INFO,
  CURRENCY_DECIMALS,
  currenciesFor,
} = require("../../../utils/countries");
const { BUSINESS_TYPES } = require("../validation/companies.schema");
const companiesService = require("../services/companies.service");
const clientContext = require("../../../utils/clientContext");

exports.options = (req, res) =>
  ok(res, {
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
