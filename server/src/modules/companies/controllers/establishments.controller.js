const { ok, created } = require("../../../utils/response");
const clientContext = require("../../../utils/clientContext");
const establishmentsService = require("../services/establishments.service");

exports.list = async (req, res) =>
  ok(
    res,
    await establishmentsService.listEstablishments(
      req.company.id,
      req.valid.query,
    ),
  );

exports.get = async (req, res) =>
  ok(
    res,
    await establishmentsService.getEstablishment(
      req.company.id,
      req.valid.params.establishmentId,
    ),
  );

exports.create = async (req, res) => {
  const establishment = await establishmentsService.createEstablishment(
    req.company.id,
    req.user.id,
    req.valid.body,
    clientContext(req),
  );
  return created(res, establishment, {
    location: `/api/v1/companies/${req.company.id}/establishments/${establishment.id}`,
  });
};

exports.update = async (req, res) =>
  ok(
    res,
    await establishmentsService.updateEstablishment(
      req.company.id,
      req.valid.params.establishmentId,
      req.user.id,
      req.valid.body,
      clientContext(req),
    ),
  );
